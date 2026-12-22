import { CargaFilas, CargaModulo } from '@/shared/ui/CargaModulo';
import { FechaResumenRecepcion } from './FechaResumenRecepcion';
import { fechaRecepcionInput, fechaRecepcionIso, type FechaResumenOrigen } from './fechaRecepcion';
import { numeroDocumentoRecepcion, numeroRecepcionActual } from './numeroRecepcion';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { EmptyState } from '@/shared/ui/EmptyState';
import { toast } from '@/shared/ui/Toast';
import { dateTime } from '@/shared/lib/format';
import { useRealtime } from '@/shared/lib/useRealtime';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { ResumenGeneral } from './ResumenGeneral';
import { ReporteDiaRecepcionesAcceso } from './ReporteDiarioRecepcionesModal';
import { empresaWhatsapp, kgWhatsapp, porcentajeWhatsapp, ResumenRecepcionWhatsapp } from './ResumenRecepcionWhatsapp';
import { AlmacenSelectAgrupado, AlmacenPicker } from '@/modules/inventario/AlmacenPicker';
import { listAlmacenes, crearAlmacen } from '@/modules/inventario/almacenes.repository';
import type { Almacen } from '@/shared/lib/types';
import {
  listRecepciones, crearRecepcion, actualizarRecepcion, eliminarRecepcion,
  listMinerales, crearMineral, actualizarMineral, setMineralActivo,
  listProcedencias, crearProcedencia, actualizarProcedencia, eliminarProcedencia,
  listAnalisis, crearAnalisis, actualizarAnalisis, eliminarAnalisis,
  listHumedadProv, crearHumedadProv, actualizarHumedadProv, eliminarHumedadProv,
  listHumedadFinal, eliminarHumedadFinal,
  sincronizarHumedadFinalPorProcedencia,
  promedioCol, sumaCol,
  listPesajes, crearPesaje, actualizarPesaje, eliminarPesaje, bigBagLado, catLado, totalNetoLado, netoPorProcedencia, netoPorProcedenciaGrupo,
  listConciliaciones, crearConciliacion, actualizarConciliacion, eliminarConciliacion,
  totalReportadoConcil, kgFaltanteConcil, kgNoLlegoConcil, pctNoLlegoConcil,
  listTotales, crearTotales, actualizarTotales, eliminarTotales, gastosAcopioDeGrupo,
  totalMonedaCentro, sumSnO2, totalMonedaTotal, tasaRecepcionada,
  esRecepcionCompartida, SOCIO_COMPARTIDO,
  listGrupos, crearGrupo, eliminarGrupo, actualizarGrupo,
  listCierres, nextNumeroCierre, crearCierre, eliminarCierre, reabrirCierre, resumenDeCierre, leerNumeroRecepcionActivo,
  type Recepcion, type RecepcionMineral, type RecepcionProcedencia, type RecepcionAnalisis, type ValorMineral,
  type HumedadProv, type HumedadFinal, type RecepcionPesaje, type PesajeBigbag, type PesoModo,
  type RecepcionConciliacion, type CentroConcil, type RecepcionTotales, type CentroTotal,
  type RecepcionGrupo, type RecepcionCierre,
} from './recepciones.repository';

/* es-VE: acepta coma o punto como decimal al tipear. */
/**
 * Parser es-VE de PESOS/montos en Kg. La coma es SIEMPRE el decimal; el punto es
 * separador de MILES… salvo cuando es claramente un decimal tipeado con punto:
 * un único punto con 1–2 dígitos detrás (ej. `1.19` → 1,19 · `1.5` → 1,5), porque
 * los grupos de miles siempre llevan 3 dígitos. `1.038` / `4.524` (3 dígitos) o
 * varios puntos siguen siendo miles (`1.038,70` → 1038,70).
 */
function parseNum(s: string): number | null {
  const raw = String(s ?? '').trim().replace(/\s/g, '');
  if (raw === '') return null;
  let t: string;
  if (raw.includes(',')) {
    t = raw.replace(/\./g, '').replace(',', '.');          // coma decimal, puntos = miles
  } else if (raw.includes('.')) {
    const parts = raw.split('.');
    t = parts.length === 2 && parts[1].length !== 3 ? raw  // un punto con 1–2 dígitos = decimal
      : raw.replace(/\./g, '');                            // varios puntos o grupo de 3 = miles
  } else {
    t = raw;
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Parser de las casillas del LABORATORIO (leyes/%: valores chicos, nunca miles).
 * Acá el punto Y la coma son separador DECIMAL: `0.48` y `0,48` valen ambos 0,48
 * (a diferencia de los pesos en Kg, donde `1.500` = 1500). El ÚLTIMO separador es
 * el decimal; cualquier otro punto/coma se ignora.
 */
function parseNumCell(s: string): number | null {
  const raw = String(s ?? '').trim().replace(/\s/g, '');
  if (raw === '') return null;
  const sep = Math.max(raw.lastIndexOf(','), raw.lastIndexOf('.'));
  const t = sep >= 0
    ? raw.slice(0, sep).replace(/[.,]/g, '') + '.' + raw.slice(sep + 1).replace(/[.,]/g, '')
    : raw;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Número → texto para inputs de PESOS (Kg): el punto decimal de JS pasa a coma, así
 * `parseNum` (que trata el punto como separador de MILES en es-VE) lo lee correcto.
 * Sin esto, `String(1038.7)`="1038.7" → parseNum borra el punto → 10387 (bug ×10).
 */
const numInput = (n: number | null | undefined): string =>
  (n == null || !Number.isFinite(Number(n))) ? '' : String(n).replace('.', ',');

// Fecha (día) en formato es-VE: 30/06/2026.
const diaVE = (iso: string) => new Date(iso).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });

/* ───────────── Grilla de laboratorio (metales en filas, lecturas en columnas) ─────────────
   Cada metal es una FILA (5 a la izquierda, 5 a la derecha). Las lecturas A, B, C, D… son
   COLUMNAS que se agregan con un botón. PROM de cada metal = promedio de sus lecturas con dato
   (2 decimales, redondeo). Un botón GUARDAR persiste todo. */

/** Etiqueta de columna de lectura: 0→A, 25→Z, 26→AA… */
function colLetra(i: number): string {
  let s = ''; let n = i + 1;
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
/** 2 decimales con redondeo (si el 3er decimal es ≥5 sube). */
function round2(n: number): number { return Math.round((n + Number.EPSILON) * 100) / 100; }
/** Formatea SIEMPRE a 2 decimales (es-VE) con redondeo half-up. Para todo RECEPCIONES. */
function n2(n: number | null | undefined): string {
  if (n == null || isNaN(n as number)) return '—';
  return round2(Number(n)).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** Lee una lectura tolerando datos viejos {a,b,c,prom}. */
function lecturaNum(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'object') {
    const o = v as ValorMineral;
    if (o.prom != null && Number.isFinite(Number(o.prom))) return Number(o.prom);
    const xs = [o.a, o.b, o.c].filter((x) => x != null && Number.isFinite(Number(x))).map(Number);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  }
  return null;
}

/** Una lectura = una columna (un registro de recepcion_analisis). id null = nueva (sin guardar). */
type LecturaCol = { id: string | null; vals: Record<string, string>; numeros: string; procedencia: string };
function buildCols(analisis: RecepcionAnalisis[]): LecturaCol[] {
  return [...analisis].sort((a, b) => a.n_analisis - b.n_analisis).map((a) => {
    const vals: Record<string, string> = {};
    for (const [clave, v] of Object.entries(a.valores ?? {})) { const n = lecturaNum(v); if (n != null) vals[clave] = String(n); }
    return { id: a.id, vals, numeros: a.numeros ?? '', procedencia: (a.procedencia ?? '').trim().toUpperCase() };
  });
}
const SIN_PROC = '— Sin procedencia —';

function LabGrid({ grupoId, minerales, analisis, canWrite, actor, miNombre, onReload, onConfig, procOpciones = [] }: {
  grupoId: string; minerales: RecepcionMineral[]; analisis: RecepcionAnalisis[]; canWrite: boolean;
  actor: string; miNombre: string; onReload: () => Promise<void>; onConfig?: () => void;
  procOpciones?: Array<{ nombre: string; color: string | null }>;
}) {
  const [cols, setCols] = useState<LecturaCol[]>(() => buildCols(analisis));
  const [delIds, setDelIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [procedenciaActiva, setProcedenciaActiva] = useState('');
  // Re-sincroniza al cambiar el set de IDs guardados (alta/baja/recarga); preserva ediciones locales si no cambió.
  const idsKey = analisis.map((a) => a.id).join(',');
  const lastIds = useRef(idsKey);
  useEffect(() => {
    if (lastIds.current !== idsKey) { lastIds.current = idsKey; setCols(buildCols(analisis)); setDelIds([]); }
  }, [idsKey, analisis]);

  if (!minerales.length) return <EmptyState message="Sin minerales configurados. Usá «⚙ Configurar minerales»." icon="🧪" />;

  const mitad = Math.ceil(minerales.length / 2);
  const bloques = minerales.length > mitad ? [minerales.slice(0, mitad), minerales.slice(mitad)] : [minerales];

  const setCell = (ci: number, clave: string, val: string) => setCols((cs) => cs.map((c, j) => (j === ci ? { ...c, vals: { ...c.vals, [clave]: val } } : c)));
  const setNumeros = (ci: number, val: string) => setCols((cs) => cs.map((c, j) => (j === ci ? { ...c, numeros: val } : c)));
  const addCol = (procedencia: string) => {
    setCols((cs) => [...cs, { id: null, vals: {}, numeros: '', procedencia: procedencia === SIN_PROC ? '' : procedencia }]);
  };
  const removeCol = (ci: number) => setCols((cs) => { const c = cs[ci]; if (c?.id) setDelIds((d) => [...d, c.id!]); return cs.filter((_, j) => j !== ci); });

  // PROM por metal SOLO sobre las lecturas de la procedencia indicada (índices globales gis).
  const promMetal = (clave: string, gis: number[]): number | null => {
    const xs = gis.map((gi) => parseNumCell(cols[gi]?.vals[clave])).filter((x): x is number => x != null);
    return xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  };
  const colorDe = (n: string) => procOpciones.find((o) => o.nombre === n)?.color ?? null;

  // Agrupa las lecturas por procedencia, preservando el índice GLOBAL de cada columna.
  const grupos: Array<{ proc: string; gis: number[] }> = (() => {
    const orden: string[] = [];
    const map = new Map<string, number[]>();
    cols.forEach((c, gi) => {
      const key = c.procedencia || SIN_PROC;
      if (!map.has(key)) { map.set(key, []); orden.push(key); }
      map.get(key)!.push(gi);
    });
    // Ordena: primero las del catálogo (en su orden), luego extras alfabéticas, y SIN_PROC al final.
    const catOrden = procOpciones.map((o) => o.nombre);
    orden.sort((a, b) => {
      if (a === SIN_PROC) return 1; if (b === SIN_PROC) return -1;
      const ia = catOrden.indexOf(a), ib = catOrden.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1; if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    return orden.map((proc) => ({ proc, gis: map.get(proc)! }));
  })();

  async function guardar() {
    setSaving(true);
    try {
      for (const id of delIds) await eliminarAnalisis(id, { actor, actorName: miNombre });
      let n = analisis.reduce((m, a) => Math.max(m, a.n_analisis), 0);
      for (const c of cols) {
        const vacia = minerales.every((m) => parseNumCell(c.vals[m.clave]) == null) && !c.numeros.trim();
        if (!c.id && vacia) continue; // no creamos lecturas vacías
        const valores: Record<string, ValorMineral> = {};
        for (const m of minerales) valores[m.clave] = { prom: parseNumCell(c.vals[m.clave]) };
        const procedencia = c.procedencia.trim() || null;
        if (c.id) await actualizarAnalisis(c.id, { valores, numeros: c.numeros, procedencia }, { actor, actorName: miNombre });
        else { n += 1; await crearAnalisis(grupoId, { n_analisis: n, valores, numeros: c.numeros, procedencia }, actor, miNombre); }
      }
      setDelIds([]);
      toast('Análisis químicos guardados', 'success');
      await onReload();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error'); }
    finally { setSaving(false); }
  }

  // Una tabla (mitad de minerales) para las columnas gis de una procedencia.
  const tabla = (bloque: RecepcionMineral[], gis: number[], key: number) => (
    <div className="table-wrap" key={key} style={{ overflowX: 'auto' }}>
      <table className="table" style={{ fontSize: '.82rem', margin: 0 }}>
        <thead>
          <tr>
            <th style={{ minWidth: 150 }}>Metal</th>
            {gis.map((gi, k) => (
              <th key={gi} style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                {colLetra(k)}{canWrite && <button className="btn btn-sm btn-ghost" style={{ padding: '0 .25rem', marginLeft: '.15rem' }} onClick={() => removeCol(gi)} title="Quitar lectura">✕</button>}
              </th>
            ))}
            <th style={{ textAlign: 'center' }}>PROM.</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style={{ fontWeight: 700 }} title="Números de la lectura (podés poner varios, ej. 34, 34, 645)"># <span className="muted" style={{ fontSize: '.68rem', fontWeight: 500 }}>(nºs)</span></td>
            {gis.map((gi) => (
              <td key={gi} style={{ padding: 2 }}>
                {canWrite ? (
                  <input className="input mono" style={{ width: 84, textAlign: 'center', padding: '.2rem .25rem' }}
                    value={cols[gi].numeros} onChange={(e) => setNumeros(gi, e.target.value)} placeholder="34, 34, 645" />
                ) : <span className="mono">{cols[gi].numeros || '—'}</span>}
              </td>
            ))}
            <td style={{ background: 'var(--surface-2, #f1f1f1)' }} />
          </tr>
          {bloque.map((m) => {
            const prom = promMetal(m.clave, gis);
            return (
              <tr key={m.id}>
                <td style={{ fontWeight: 700, background: m.color ?? undefined, color: m.color ? '#1a1a1a' : undefined }}>
                  {m.nombre}{m.subtitulo ? <span style={{ fontSize: '.72rem', fontWeight: 500 }}> · {m.subtitulo}</span> : null}
                </td>
                {gis.map((gi) => (
                  <td key={gi} style={{ padding: 2 }}>
                    {canWrite ? (
                      <input className="input mono" style={{ width: 64, textAlign: 'center', padding: '.2rem .25rem' }} inputMode="decimal"
                        value={cols[gi].vals[m.clave] ?? ''} onChange={(e) => setCell(gi, m.clave, e.target.value)} placeholder="—" />
                    ) : <span className="mono">{cols[gi].vals[m.clave] || '—'}</span>}
                  </td>
                ))}
                <td className="mono" style={{ textAlign: 'center', fontWeight: 800, background: m.color ? `${m.color}33` : undefined }}>{prom != null ? `${n2(prom)}%` : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const procedencias = [...new Set([...procOpciones.map((o) => o.nombre.trim().toUpperCase()).filter(Boolean), ...grupos.map((g) => g.proc), SIN_PROC])];
  const visible = procedencias.includes(procedenciaActiva) ? procedenciaActiva : grupos[0]?.proc ?? procedencias[0];
  const lecturasVisibles = grupos.filter((g) => g.proc === visible);

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', marginBottom: '.6rem' }}>
        <span className="muted" style={{ fontSize: '.78rem' }}>Valores en <strong>%</strong>, agrupados <strong>por procedencia</strong>. Cada metal es una fila; las lecturas (A, B, C…) son columnas. <strong>PROM</strong> = promedio de las lecturas de esa procedencia (2 decimales).</span>
        <label style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
          Procedencia
          <select className="select" value={visible} onChange={(e) => setProcedenciaActiva(e.target.value)}>
            {procedencias.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        {canWrite && (
          <span style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {onConfig && <button className="btn btn-sm btn-ghost" onClick={onConfig}>⚙ Configurar minerales</button>}
            <button className="btn btn-sm btn-ghost" disabled={saving} onClick={() => addCol(visible)}>+ Añadir lectura</button>
            <button className="btn btn-sm btn-primary" onClick={() => void guardar()} disabled={saving}>{saving ? 'Guardando…' : '💾 Guardar análisis'}</button>
          </span>
        )}
      </div>
      {!lecturasVisibles.length && <p className="hint muted" style={{ fontSize: '.8rem', margin: '0 0 .6rem' }}>Sin lecturas para esta procedencia.</p>}
      {lecturasVisibles.map(({ proc, gis }) => {
        const sinProc = proc === SIN_PROC;
        const col = sinProc ? null : colorDe(proc);
        return (
          <div key={proc} style={{ marginBottom: '1.1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: '0 0 .45rem', paddingBottom: '.3rem', borderBottom: '2px solid var(--border,#3a3a3a)' }}>
              <span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, flexShrink: 0, background: col ?? 'transparent', border: col ? 'none' : '1px dashed var(--border,#3a3a3a)' }} />
              <strong style={{ letterSpacing: '.03em', color: sinProc ? 'var(--muted,#888)' : undefined }}>{proc}</strong>
              <span className="muted" style={{ fontSize: '.72rem' }}>· {gis.length} lectura{gis.length === 1 ? '' : 's'}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '1rem', alignItems: 'start' }}>
              {bloques.map((b, i) => tabla(b, gis, i))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── Home: tarjetas de recepción (como Combustible) ───────────── */
export function RecepcionesPage() {
  const { user } = useSession();
  const { can, appUser } = usePermissions();
  const canWrite = can('recepciones', 'escritura');
  const actor = user?.email ?? 'sistema';
  const miNombre = appUser?.nombre?.trim() || user?.email || '';

  const [grupos, setGrupos] = useState<RecepcionGrupo[]>([]);
  const [sel, setSel] = useState<RecepcionGrupo | null>(null);
  const [loading, setLoading] = useState(true);
  const [nuevoOpen, setNuevoOpen] = useState(false);
  const [nombreNuevo, setNombreNuevo] = useState('');
  const [renombrar, setRenombrar] = useState<RecepcionGrupo | null>(null);
  const [nombreEdit, setNombreEdit] = useState('');
  const [confirmar, setConfirmar] = useState<{ message: string; onConfirm: () => void; confirmText?: string; danger?: boolean; success?: boolean } | null>(null);

  const cargar = useCallback(async () => { setGrupos(await listGrupos()); }, []);
  useEffect(() => {
    let c = false; setLoading(true);
    cargar().catch((e) => { if (!c) toast(e instanceof Error ? e.message : 'Error al cargar', 'error'); }).finally(() => { if (!c) setLoading(false); });
    return () => { c = true; };
  }, [cargar]);
  useRealtime(['recepcion_grupos'], cargar);

  // La tarjeta GENERAL abre un RESUMEN de solo lectura de TODAS las recepciones
  // (todos los centros locales + el otro sistema puente). Las demás abren su detalle editable.
  if (sel) {
    const volver = () => { setSel(null); void cargar(); };
    return sel.es_general
      ? <ResumenGeneral grupo={sel} onBack={volver} />
      : <RecepcionDetalle grupo={sel} onBack={volver} />;
  }

  async function crear() {
    if (!nombreNuevo.trim()) { toast('Indicá el nombre', 'error'); return; }
    try { await crearGrupo(nombreNuevo, actor, miNombre); setNuevoOpen(false); setNombreNuevo(''); await cargar(); toast('Recepción creada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo crear', 'error'); }
  }
  function abrirRenombrar(g: RecepcionGrupo) { setRenombrar(g); setNombreEdit(g.nombre); }
  async function guardarNombre() {
    if (!renombrar) return;
    const nuevo = nombreEdit.trim();
    if (!nuevo) { toast('Indicá el nombre', 'error'); return; }
    if (nuevo === renombrar.nombre) { setRenombrar(null); return; }
    try {
      await actualizarGrupo(renombrar.id, { nombre: nuevo }, { actor, actorName: miNombre });
      setRenombrar(null); await cargar();
      toast('Nombre actualizado', 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo renombrar', 'error'); }
  }
  function borrar(g: RecepcionGrupo) {
    setConfirmar({ message: `¿Borrar la tarjeta "${g.nombre}" y TODOS sus datos?`, onConfirm: async () => {
      setConfirmar(null);
      try { await eliminarGrupo(g.id, { actor, actorName: miNombre }); await cargar(); toast('Recepción borrada', 'success'); }
      catch (e) { toast(e instanceof Error ? e.message : 'No se pudo borrar', 'error'); }
    } });
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>📥 Recepciones</h1>
          <p className="hint muted" style={{ margin: 0 }}>
            Cada centro tiene su <strong>tarjeta</strong> (se crea sola al cerrar su caja). Entrá a una para cargar sus análisis,
            humedad, pesos, conciliación y totales.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <ReporteDiaRecepcionesAcceso />
          {canWrite && <button className="btn btn-primary" onClick={() => setNuevoOpen(true)}>+ Añadir recepción</button>}
        </div>
      </div>

      {loading ? <CargaModulo tipo="tarjetas" etiqueta={"Cargando…"} /> : !grupos.length ? (
        <EmptyState message="Sin recepciones todavía. Se crean al cerrar una caja del acopio (o agregá una manual)." icon="📥" />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '1rem' }}>
          {grupos.map((g) => (
            <div key={g.id} className="card" style={{ margin: 0, cursor: 'pointer', position: 'relative' }} onClick={() => setSel(g)} title="Abrir recepción">
              <div style={{ fontSize: '2rem', lineHeight: 1 }}>{g.es_general ? '📊' : '📥'}</div>
              <strong style={{ display: 'block', marginTop: '.4rem' }}>{g.nombre}</strong>
              {g.es_general && <span className="badge" style={{ marginTop: '.35rem', display: 'inline-block' }}>Resumen · solo lectura</span>}
              {g.es_general && <div className="muted" style={{ fontSize: '.72rem', marginTop: '.35rem' }}>Todas las recepciones (MGG + sistema externo)</div>}
              <div className="muted" style={{ fontSize: '.76rem', marginTop: '.35rem' }}>Abrir →</div>
              {canWrite && (
                <div style={{ position: 'absolute', top: 6, right: 6, display: 'flex', gap: '.15rem' }}>
                  <button className="btn btn-sm btn-ghost" onClick={(e) => { e.stopPropagation(); abrirRenombrar(g); }} title="Renombrar centro">✎</button>
                  {!g.es_general && <button className="btn btn-sm btn-ghost" onClick={(e) => { e.stopPropagation(); borrar(g); }} title="Borrar">🗑</button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {nuevoOpen && (
        <Modal title="+ Nueva recepción" size="sm" onClose={() => setNuevoOpen(false)} footer={
          <>
            <button className="btn btn-ghost" onClick={() => setNuevoOpen(false)}>Cancelar</button>
            <button className="btn btn-primary" onClick={() => void crear()}>Crear</button>
          </>
        }>
          <div className="form-row">
            <label>Nombre</label>
            <input className="input" autoFocus value={nombreNuevo} onChange={(e) => setNombreNuevo(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void crear(); }} placeholder="RECEPCIÓN LA ESPERANZA" />
          </div>
          <small className="hint muted">Sus datos van manuales (sin vínculo a un cierre de caja).</small>
        </Modal>
      )}
      {renombrar && (
        <Modal title={`Renombrar · ${renombrar.nombre}`} size="sm" onClose={() => setRenombrar(null)} footer={
          <>
            <button className="btn btn-ghost" onClick={() => setRenombrar(null)}>Cancelar</button>
            <button className="btn btn-primary" onClick={() => void guardarNombre()}>Guardar</button>
          </>
        }>
          <div className="form-row">
            <label>Nombre del centro</label>
            <input className="input" autoFocus value={nombreEdit} onChange={(e) => setNombreEdit(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void guardarNombre(); }} />
          </div>
          <small className="hint muted">Se actualiza en la tarjeta y en el <strong>Resumen General</strong> (en vivo).</small>
        </Modal>
      )}
      {confirmar && (
        <ConfirmDialog title="Confirmar" message={confirmar.message} confirmText="Borrar" danger
          onConfirm={confirmar.onConfirm} onCancel={() => setConfirmar(null)} />
      )}
    </div>
  );
}

function RecepcionDetalle({ grupo, onBack }: { grupo: RecepcionGrupo; onBack: () => void }) {
  const { user } = useSession();
  const { can, appUser } = usePermissions();
  const canWrite = can('recepciones', 'escritura');
  const actor = user?.email ?? 'sistema';
  const miNombre = appUser?.nombre?.trim() || user?.email || '';
  const grupoId = grupo.id;

  const [recepciones, setRecepciones] = useState<Recepcion[]>([]);
  const [minerales, setMinerales] = useState<RecepcionMineral[]>([]);
  const [procedenciasCat, setProcedenciasCat] = useState<RecepcionProcedencia[]>([]);
  const [configProcOpen, setConfigProcOpen] = useState(false);
  const [analisis, setAnalisis] = useState<RecepcionAnalisis[]>([]);
  const [humProv, setHumProv] = useState<HumedadProv[]>([]);
  const [humFinal, setHumFinal] = useState<HumedadFinal[]>([]);
  const [pesajes, setPesajes] = useState<RecepcionPesaje[]>([]);
  const [pesajeModal, setPesajeModal] = useState<RecepcionPesaje | 'nuevo' | null>(null);
  const [conciliaciones, setConciliaciones] = useState<RecepcionConciliacion[]>([]);
  const [conciliacionOpen, setConciliacionOpen] = useState(false);
  const [totales, setTotales] = useState<RecepcionTotales[]>([]);
  const [numeroGeneral, setNumeroGeneral] = useState<number | null>(null);
  const numeroActual = numeroGeneral ?? numeroRecepcionActual(conciliaciones, totales);
  const conciliacionResumen = conciliaciones.find((c) => c.numero === numeroActual);
  const totalesResumen = totales.find((t) => t.numero === numeroActual);
  const fechaOrigen: FechaResumenOrigen | null =
    conciliacionResumen ? { tipo: 'conciliacion', id: conciliacionResumen.id, fecha: conciliacionResumen.fecha }
      : totalesResumen ? { tipo: 'totales', id: totalesResumen.id, fecha: totalesResumen.fecha }
        : recepciones[0] ? { tipo: 'recepcion', id: recepciones[0].id, fecha: recepciones[0].fecha } : null;

  const [totalesOpen, setTotalesOpen] = useState(false);
  const [resumenOpen, setResumenOpen] = useState(false);
  const [cerrarOpen, setCerrarOpen] = useState(false);
  const [historicoOpen, setHistoricoOpen] = useState(false);
  const [cierresGrupo, setCierresGrupo] = useState<RecepcionCierre[]>([]);
  const [loading, setLoading] = useState(true);
  const [recEdit, setRecEdit] = useState<Recepcion | null>(null);
  const [recNueva, setRecNueva] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [confirmar, setConfirmar] = useState<{ message: string; onConfirm: () => void; confirmText?: string; danger?: boolean; success?: boolean } | null>(null);

  const reload = useCallback(async () => {
    const [rs, ms, pc, as, hp, hf, ps, cc, tt, numero, cs] = await Promise.all([listRecepciones(grupoId), listMinerales(true), listProcedencias(true), listAnalisis(grupoId), listHumedadProv(grupoId), listHumedadFinal(grupoId), listPesajes(grupoId), listConciliaciones(grupoId), listTotales(grupoId), leerNumeroRecepcionActivo(), listCierres(grupoId)]);
    setRecepciones(rs); setMinerales(ms); setProcedenciasCat(pc); setAnalisis(as); setHumProv(hp); setHumFinal(hf); setPesajes(ps); setConciliaciones(cc); setTotales(tt);
    setNumeroGeneral(numero); setCierresGrupo(cs);
  }, [grupoId]);
  useEffect(() => {
    let cancel = false;
    setLoading(true);
    reload().catch((e) => { if (!cancel) toast(e instanceof Error ? e.message : 'Error al cargar', 'error'); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [reload]);
  useRealtime(['recepciones', 'recepcion_analisis', 'recepcion_minerales', 'recepcion_procedencias', 'recepcion_humedad_prov', 'recepcion_humedad_final', 'recepcion_pesajes', 'recepcion_conciliaciones', 'recepcion_totales', 'recepcion_cierres'], reload);

  // Procedencias ya usadas (recepciones + pesajes) para el desplegable de la tabla de PESOS.
  const procedenciasSugeridas = useMemo(() => {
    const set = new Set<string>();
    for (const r of recepciones) { const p = (r.procedencia ?? '').trim().toUpperCase(); if (p) set.add(p); }
    for (const pj of pesajes) for (const b of pj.bigbags ?? []) {
      const h = (b.proc_h ?? '').trim().toUpperCase(); if (h) set.add(h);
      const s = (b.proc_s ?? '').trim().toUpperCase(); if (s) set.add(s);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [recepciones, pesajes]);

  // Opciones de procedencia (catálogo + usadas en análisis/recepciones/pesajes) con color, para el LabGrid.
  const procOpciones = useMemo<Array<{ nombre: string; color: string | null }>>(() => {
    const cat = procedenciasCat.map((p) => ({ nombre: p.nombre.trim().toUpperCase(), color: p.color ?? null }));
    const catNames = new Set(cat.map((c) => c.nombre));
    const usadasAnalisis = analisis.map((a) => (a.procedencia ?? '').trim().toUpperCase()).filter(Boolean);
    const extras = Array.from(new Set([...procedenciasSugeridas, ...usadasAnalisis]))
      .filter((n) => n && !catNames.has(n)).map((nombre) => ({ nombre, color: null as string | null }));
    return [...cat, ...extras];
  }, [procedenciasCat, procedenciasSugeridas, analisis]);

  // Subtotales de NETO SECO por procedencia (Σ sobre todos los pesajes) para Conciliación y Totales.
  const subtotalesProcSeco = useMemo<Array<{ proc: string; kg: number }>>(() =>
    Array.from(netoPorProcedenciaGrupo(pesajes, 's').entries())
      .map(([proc, kg]) => ({ proc, kg }))
      .sort((a, b) => a.proc.localeCompare(b.proc)),
  [pesajes]);

  function borrarRecepcion(r: Recepcion) {
    setConfirmar({
      message: `¿Borrar la recepción #${r.item} (${n2(r.peso_kg)} Kg · ${r.procedencia})?`,
      onConfirm: async () => {
        setConfirmar(null);
        try { await eliminarRecepcion(r.id, { actor, actorName: miNombre }); await reload(); toast('Recepción borrada', 'success'); }
        catch (e) { toast(e instanceof Error ? e.message : 'No se pudo borrar', 'error'); }
      },
    });
  }
  async function agregarHumProv() {
    try { await crearHumedadProv(grupoId, actor, miNombre); await reload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo agregar', 'error'); }
  }
  // Humedad Final = UNA fila por procedencia, con su neto seco. Se sincroniza desde
  // los pesos (y también automáticamente al guardar/borrar un pesaje).
  async function agregarHumFinal() {
    try {
      const procs = await sincronizarHumedadFinalPorProcedencia(grupoId, actor, miNombre);
      await reload();
      toast(procs.length ? `Humedad Final sincronizada · ${procs.length} procedencia(s)` : 'No hay procedencias con peso en los pesajes.', procs.length ? 'success' : 'info');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo sincronizar', 'error'); }
  }
  // Sincroniza la Humedad Final por procedencia sin bloquear el flujo (tras un pesaje).
  async function syncHumFinalSilencioso() {
    try { await sincronizarHumedadFinalPorProcedencia(grupoId, actor, miNombre); }
    catch { /* no bloquea el guardado del pesaje */ }
  }
  function borrarHumProv(h: HumedadProv) {
    setConfirmar({ message: '¿Borrar esta fila de Humedad Provisional?', onConfirm: async () => {
      setConfirmar(null);
      try { await eliminarHumedadProv(h.id, { actor, actorName: miNombre }); await reload(); } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo borrar', 'error'); }
    } });
  }
  function borrarHumFinal(h: HumedadFinal) {
    setConfirmar({ message: '¿Borrar esta fila de Humedad Final?', onConfirm: async () => {
      setConfirmar(null);
      try { await eliminarHumedadFinal(h.id, { actor, actorName: miNombre }); await reload(); } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo borrar', 'error'); }
    } });
  }
  function borrarPesaje(p: RecepcionPesaje) {
    setConfirmar({ message: `¿Borrar el pesaje #${p.item} (${p.bigbags.length} bigbag/s)?`, onConfirm: async () => {
      setConfirmar(null);
      try { await eliminarPesaje(p.id, { actor, actorName: miNombre }); await syncHumFinalSilencioso(); await reload(); toast('Pesaje borrado', 'success'); }
      catch (e) { toast(e instanceof Error ? e.message : 'No se pudo borrar', 'error'); }
    } });
  }

  function mensajeRecepcion() {
    const recibido = recepciones.reduce((sum, r) => sum + Number(r.peso_kg ?? 0), 0);
    const humedo = pesajes.reduce((sum, p) => sum + Number(p.total_neto_humedo ?? 0), 0);
    const seco = pesajes.reduce((sum, p) => sum + Number(p.total_neto_seco ?? 0), 0);
    const lineas = [
      `📥 *RECEPCIÓN DE CASITERITA${numeroActual == null ? '' : ` N.º ${numeroActual}`} · RESUMEN*`, `🏭 *${grupo.nombre}*`, '',
      `📦 *Recepciones:* ${recepciones.length} · ${kgWhatsapp(recibido)} recibidos`,
    ];
    if (pesajes.length) lineas.push(`⚖ *Pesajes:* ${pesajes.length} · ${kgWhatsapp(humedo)} neto húmedo · ${kgWhatsapp(seco)} neto seco`);
    const bolsas = pesajes.flatMap((p) => p.bigbags ?? []);
    const pesoBruto = (lado: 'h' | 's') => bolsas.reduce((sum, b) => sum + Number((lado === 'h' ? b.peso_h : b.peso_s) ?? 0), 0);
    const bigBags = (lado: 'h' | 's') => bolsas.reduce((sum, b) => {
      const peso = lado === 'h' ? b.peso_h : b.peso_s;
      return catLado(b, lado) === 'bigbag' && Number(peso) > 0 ? sum + (Number(b.cant) || 1) : sum;
    }, 0);
    if (bolsas.length) {
      lineas.push(`🧺 *Big Bags pesados:* ${bigBags('h')} en húmedo · ${bigBags('s')} en seco`);
      lineas.push(`⚖ *Peso bruto:* ${kgWhatsapp(pesoBruto('h'))} húmedo · ${kgWhatsapp(pesoBruto('s'))} seco`);
    }
    const conciliacion = conciliaciones.find((c) => c.numero === numeroActual);
    const total = totales.find((t) => t.numero === numeroActual);
    const tasaFinal = Number(total?.tasa_final) || Number(conciliacion?.tasa) || 0;
    const tasasCierre = [...new Set(recepciones.map((r) => Number(r.tasa)).filter((tasa) => tasa > 0))];
    const usdKg = (tasa: number) => `USD ${n2(tasa)}/kg`;
    if (tasaFinal > 0) lineas.push(`💵 *Tasa final:* ${usdKg(tasaFinal)}`);
    else if (tasasCierre.length) lineas.push(`💵 *Tasa de recepción:* ${tasasCierre.map(usdKg).join(' · ')}`);
    else lineas.push('💵 *Tasa:* Sin registrar');
    if (subtotalesProcSeco.length) {
      lineas.push('', '*Neto seco por procedencia*', ...subtotalesProcSeco.map(({ proc, kg }) => `🔹 ${proc} · ${kgWhatsapp(kg)}`));
    }
    const lecturasSn = new Map<string, number[]>();
    for (const a of analisis) {
      const proc = a.procedencia?.trim().toUpperCase() || 'Sin procedencia';
      const sn = lecturaNum(a.valores?.sn);
      if (sn != null) lecturasSn.set(proc, [...(lecturasSn.get(proc) ?? []), sn]);
    }
    if (analisis.length) lineas.push('', `🧪 *Laboratorio:* ${analisis.length} lecturas`);
    for (const [proc, valores] of lecturasSn) {
      const promedio = valores.reduce((sum, valor) => sum + valor, 0) / valores.length;
      lineas.push(`🔹 ${proc} · Sn promedio ${porcentajeWhatsapp(promedio)}`);
    }
    const humedadProvisional = humProv.filter((h) => h.pct_humedad != null).map((h) => Number(h.pct_humedad));
    if (humedadProvisional.length) {
      const promedio = humedadProvisional.reduce((sum, valor) => sum + valor, 0) / humedadProvisional.length;
      lineas.push(`💧 *Humedad provisional promedio:* ${porcentajeWhatsapp(promedio)}`);
    }
    const humedad = humFinal.filter((h) => h.pct_humedad != null);
    if (humedad.length) lineas.push('', '*Humedad final*', ...humedad.map((h) =>
      `🔹 ${h.procedencia || 'Sin procedencia'} · ${porcentajeWhatsapp(Number(h.pct_humedad))}`));
    if (conciliacion) {
      const faltante = conciliacion.kg_faltante == null ? '' : ` · faltante ${kgWhatsapp(Number(conciliacion.kg_faltante))}`;
      lineas.push(`📋 *Última conciliación:* N.º ${conciliacion.numero}${faltante}`);
    }
    if (total) lineas.push(`📊 *Último total registrado:* N.º ${total.numero}${total.total_sno2_final == null ? '' : ` · SnO₂ final ${kgWhatsapp(Number(total.total_sno2_final))}`}`);
    return [...lineas, '', empresaWhatsapp].join('\n');
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <button className="btn btn-sm btn-ghost" onClick={onBack} style={{ marginBottom: '.4rem' }}>← Volver a recepciones</button>
          <h1 style={{ margin: 0 }}>📥 {grupo.nombre}</h1>
          <p className="hint muted" style={{ margin: 0 }}>
            Paso intermedio del acopio: al cerrar la caja de un centro, su <strong>saldo de Kg de casiterita</strong> entra acá como recepción
            (no al inventario todavía). El laboratorio carga sus análisis por mineral.
          </p>
        </div>
      </div>

      {/* ───────────── Barra de acciones (CONCILIACIÓN · TOTALES · RESÚMENES · CERRAR) ───────────── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', marginBottom: '1.25rem' }}>
        <button className="btn btn-primary" onClick={() => setConciliacionOpen(true)}>⚖ Conciliación</button>
        <button className="btn btn-primary" onClick={() => setTotalesOpen(true)}>Σ Totales</button>
        <button className="btn btn-primary" onClick={() => setResumenOpen(true)} disabled={loading}>📊 Resúmenes</button>
        <ResumenRecepcionWhatsapp texto={mensajeRecepcion()} disabled={loading || !(recepciones.length || pesajes.length || analisis.length || humProv.length || humFinal.length || conciliaciones.length || totales.length)} />
        <ReporteDiaRecepcionesAcceso grupoIdInicial={grupo.id} />
        <button className="btn btn-ghost" onClick={() => setHistoricoOpen(true)} style={{ marginLeft: 'auto' }} title="Ver el histórico de recepciones cerradas de este centro y reabrir si es necesario">
          📚 Histórico{cierresGrupo.length > 0 ? ` (${cierresGrupo.length})` : ''}
        </button>
        {canWrite && <button className="btn btn-warning" onClick={() => setCerrarOpen(true)}>🔒 Cerrar recepción</button>}
      </div>


      {resumenOpen && (
        <Modal title="📊 Resumen · Hoja de recepción" size="md" onClose={() => setResumenOpen(false)} footer={
          <>
            <button className="btn btn-ghost" onClick={() => setResumenOpen(false)}>Cerrar</button>
            <button className="btn btn-primary" onClick={() => void import('./recepcionResumenPdf')
              .then(({ descargarResumenRecepcionPdf }) => descargarResumenRecepcionPdf({ grupo, numeroOficial: numeroActual, recepciones, pesajes, analisis, minerales, conciliaciones, totales }))
              .catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar el resumen', 'error'))}>↓ PDF (vista previa)</button>
          </>
        }>
          {fechaOrigen ? <FechaResumenRecepcion key={fechaOrigen.id + fechaOrigen.fecha} origen={fechaOrigen} canWrite={canWrite} onSaved={reload} />
            : <p className="hint muted">Registra una recepción, conciliación o totales para editar la fecha del resumen.</p>}
        </Modal>
      )}

      {/* ───────────── Tabla de Recepciones ───────────── */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>📦 Recepciones</span>
          {canWrite && <button className="btn btn-sm btn-primary" onClick={() => setRecNueva(true)}>+ Nueva recepción</button>}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th style={{ width: 70 }}>Item</th><th>Fecha y hora</th><th style={{ textAlign: 'right' }}>Peso (Kg)</th><th>Procedencia</th><th>Centro de Acopio</th>{canWrite && <th></th>}</tr></thead>
            <tbody>
              {loading ? (
                <CargaFilas columnas={6} etiqueta={"Cargando…"} />
              ) : !recepciones.length ? (
                <tr><td colSpan={6}><EmptyState message="Sin recepciones. Se crean al cerrar una caja del acopio (o agregá una manual)." icon="📥" /></td></tr>
              ) : recepciones.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.item}</td>
                  <td className="muted" style={{ fontSize: '.85rem' }}>{dateTime(r.fecha)}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(r.peso_kg)}</td>
                  <td><strong>{r.procedencia}</strong></td>
                  <td>{r.centro_nombre ? `Centro de Acopio ${r.centro_nombre}` : '—'}</td>
                  {canWrite && (
                    <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                      <button className="btn btn-sm btn-ghost" onClick={() => setRecEdit(r)} title="Editar">✎</button>
                      <button className="btn btn-sm btn-ghost" onClick={() => void borrarRecepcion(r)} title="Borrar">🗑</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            {recepciones.length > 0 && (
              <tfoot>
                <tr><td colSpan={2} style={{ fontWeight: 700 }}>Total recibido</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(recepciones.reduce((a, r) => a + Number(r.peso_kg), 0))} Kg</td>
                  <td colSpan={canWrite ? 3 : 2}></td></tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* ───────────── Título de la grilla de laboratorio ───────────── */}
      <div className="card" style={{ textAlign: 'center', fontWeight: 800, fontSize: '1.05rem', letterSpacing: '.04em', background: 'rgba(255,138,0,.10)', color: 'var(--primary, #ff8a00)', borderBottom: '2px solid rgba(255,138,0,.45)', marginBottom: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}>
        RECEPCIÓN GLOBAL LABORATORIO
      </div>

      {/* ───────────── Grilla de Laboratorio (metales en filas, lecturas en columnas) ───────────── */}
      <div className="card" style={{ borderTopLeftRadius: 0, borderTopRightRadius: 0 }}>
        <LabGrid key={grupoId} grupoId={grupoId} minerales={minerales} analisis={analisis} canWrite={canWrite}
          actor={actor} miNombre={miNombre} onReload={reload} onConfig={() => setConfigOpen(true)} procOpciones={procOpciones} />
      </div>

      {/* ───────────── Humedad (Provisional + Final, lado a lado) ───────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1rem', marginTop: '1.25rem' }}>
        <HumedadProvCard filas={humProv} netoHumedoSum={pesajes.reduce((a, p) => a + Number(p.total_neto_humedo ?? 0), 0)} canWrite={canWrite} onAgregar={agregarHumProv} onBorrar={borrarHumProv} onReload={reload} />
        <HumedadFinalCard filas={humFinal} netoSeco={pesajes.reduce((a, p) => a + Number(p.total_neto_seco ?? 0), 0)} canWrite={canWrite} onAgregar={agregarHumFinal} onBorrar={borrarHumFinal} onReload={reload} />
      </div>

      {/* ───────────── Pesos (Bigbags) · histórico ───────────── */}
      <div className="card" style={{ marginTop: '1.25rem' }}>
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem' }}>
          <span>⚖ Pesos (Bigbags)</span>
          <div style={{ display: 'flex', gap: '.4rem' }}>
            {canWrite && <button className="btn btn-sm btn-ghost" onClick={() => setConfigProcOpen(true)}>⚙ Configurar procedencias</button>}
            {canWrite && <button className="btn btn-sm btn-primary" onClick={() => setPesajeModal('nuevo')}>+ Añadir pesos</button>}
          </div>
        </div>
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.85rem' }}>
            <thead><tr><th>Pesos guardados</th><th style={{ textAlign: 'right' }}>Bigbags</th><th style={{ textAlign: 'right' }}>Total neto húmedo</th><th style={{ textAlign: 'right' }}>Total neto seco</th>{canWrite && <th></th>}</tr></thead>
            <tbody>
              {!pesajes.length ? (
                <tr><td colSpan={canWrite ? 5 : 4}><EmptyState message="Sin pesos guardados. Usá «+ Añadir pesos»." icon="⚖" /></td></tr>
              ) : pesajes.map((p) => (
                <tr key={p.id} style={{ cursor: canWrite ? 'pointer' : undefined }} onClick={canWrite ? () => setPesajeModal(p) : undefined} title={canWrite ? 'Ver / editar el detalle de ese día' : undefined}>
                  <td><strong>📅 PESOS GUARDADOS DÍA {diaVE(p.fecha)}</strong> <span className="muted" style={{ fontSize: '.8rem' }}>· {dateTime(p.fecha)}</span></td>
                  <td className="mono" style={{ textAlign: 'right' }}>{p.bigbags.length}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(p.total_neto_humedo ?? totalNetoLado(p.bigbags, 'h'))}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(p.total_neto_seco ?? totalNetoLado(p.bigbags, 's'))}</td>
                  {canWrite && (
                    <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <button className="btn btn-sm btn-ghost" onClick={() => setPesajeModal(p)} title="Ver / editar">✎</button>
                      <button className="btn btn-sm btn-ghost" onClick={() => void borrarPesaje(p)} title="Borrar">🗑</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {pesajeModal && (
        <PesajeModal grupoId={grupoId} pesaje={pesajeModal === 'nuevo' ? null : pesajeModal} actor={actor} miNombre={miNombre}
          procedenciasSugeridas={procedenciasSugeridas} procedenciasCat={procedenciasCat}
          onClose={() => setPesajeModal(null)} onSaved={async () => { setPesajeModal(null); await syncHumFinalSilencioso(); await reload(); }} />
      )}
      {conciliacionOpen && (
        <ConciliacionModal numeroActual={numeroActual} grupoId={grupoId} conciliaciones={conciliaciones} recepciones={recepciones} canWrite={canWrite} actor={actor} miNombre={miNombre}
          netoSecoSum={pesajes.reduce((a, p) => a + Number(p.total_neto_seco ?? 0), 0)}
          netoHumedoSum={pesajes.reduce((a, p) => a + Number(p.total_neto_humedo ?? 0), 0)} subtotalesProc={subtotalesProcSeco}
          onReload={reload} onClose={() => setConciliacionOpen(false)} confirmar={setConfirmar} />
      )}
      {totalesOpen && (
        <TotalesModal numeroActual={numeroActual} grupoId={grupoId} grupoNombre={grupo.nombre} totales={totales} recepciones={recepciones} canWrite={canWrite} actor={actor} miNombre={miNombre}
          netoSecoSum={pesajes.reduce((a, p) => a + Number(p.total_neto_seco ?? 0), 0)}
          netoHumedoSum={pesajes.reduce((a, p) => a + Number(p.total_neto_humedo ?? 0), 0)} subtotalesProc={subtotalesProcSeco}
          mermaHumProv={(promedioCol(humProv.map((f) => pctHumProv(f.peso_humedo, f.peso_seco))) ?? 0) / 100 * pesajes.reduce((a, p) => a + Number(p.total_neto_humedo ?? 0), 0)}
          mermaHumFinal={mermaFinal(round2(sumaCol(humFinal.map((f) => f.peso_kg))), round2(sumaCol(humFinal.map((f) => f.peso_recogido))))}
          onReload={reload} onClose={() => setTotalesOpen(false)} confirmar={setConfirmar} />
      )}
      {cerrarOpen && (
        <CerrarRecepcionModal numeroActual={numeroActual} grupo={grupo} actor={actor} miNombre={miNombre} confirmar={setConfirmar}
          datos={{ recepciones, minerales, analisis, humProv, humFinal, pesajes, conciliaciones, totales }}
          onCerrado={reload} onClose={() => setCerrarOpen(false)} />
      )}
      {historicoOpen && (
        <HistoricoCierresGrupoModal
          grupo={grupo}
          cierres={cierresGrupo}
          canWrite={canWrite}
          actor={actor}
          miNombre={miNombre}
          confirmar={setConfirmar}
          onReload={reload}
          onClose={() => setHistoricoOpen(false)}
        />
      )}

      {recNueva && (
        <RecepcionFormModal grupoId={grupoId} actor={actor} miNombre={miNombre} onClose={() => setRecNueva(false)} onSaved={async () => { setRecNueva(false); await reload(); }} />
      )}
      {recEdit && (
        <RecepcionFormModal grupoId={grupoId} recepcion={recEdit} actor={actor} miNombre={miNombre} onClose={() => setRecEdit(null)} onSaved={async () => { setRecEdit(null); await reload(); }} />
      )}
      {configOpen && (
        <ConfigMineralesModal onClose={() => setConfigOpen(false)} onChanged={reload} />
      )}
      {configProcOpen && (
        <ConfigProcedenciasModal onClose={() => setConfigProcOpen(false)} onChanged={reload} />
      )}
      {confirmar && (
        <ConfirmDialog title="Confirmar" message={confirmar.message}
          confirmText={confirmar.confirmText ?? 'Borrar'} danger={confirmar.danger ?? !confirmar.success} success={confirmar.success}
          onConfirm={confirmar.onConfirm} onCancel={() => setConfirmar(null)} />
      )}
    </div>
  );
}

/* ───────────── Fila de análisis (edición inline, guarda al salir del campo) ───────────── */
/* ───────────── Celda numérica editable (guarda al salir del campo) ───────────── */
function NumCell({ value, suffix, canWrite, onSave }: {
  value: number | null; suffix?: string; canWrite: boolean; onSave: (n: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft != null ? draft : (value == null ? '' : String(value));
  return (
    <td style={{ padding: 2, textAlign: 'center' }}>
      {canWrite ? (
        <input className="input mono" style={{ width: 96, textAlign: 'right', padding: '.2rem .3rem' }} inputMode="decimal"
          value={shown} onChange={(e) => setDraft(e.target.value)}
          onBlur={() => { if (draft != null) { onSave(parseNum(draft)); setDraft(null); } }} />
      ) : <span className="mono">{value != null ? `${n2(value)}${suffix ?? ''}` : '—'}</span>}
    </td>
  );
}

/* ───────────── Humedad Provisional ─────────────
   % Humedad   = 100 − (Peso seco ÷ Peso Húmedos) × 100   (calculada, no se escribe; 2 dec, redondeo)
   Merma peso H2O = Peso (Gr) Húmedos × % Humedad ÷ 100   (calculada, no se escribe). */
const pctHumProv = (humedo: number | null, seco: number | null): number | null => {
  const h = Number(humedo) || 0;
  if (h === 0) return null;
  return round2(100 - (Number(seco) || 0) / h * 100);
};
/** Merma peso H2O = % Humedad × Total neto húmedo (Kg de los bigbags), NO el peso de la
 *  muestra en gramos. El % sale de la muestra (húmedo/seco); se aplica al neto húmedo real. */
const mermaProv = (humedo: number | null, seco: number | null, totalNetoHumedo: number) => {
  const pct = pctHumProv(humedo, seco);
  return pct == null ? 0 : round2(pct / 100 * (Number(totalNetoHumedo) || 0));
};
function HumedadProvCard({ filas, netoHumedoSum, canWrite, onAgregar, onBorrar, onReload }: {
  filas: HumedadProv[]; netoHumedoSum: number; canWrite: boolean; onAgregar: () => void; onBorrar: (h: HumedadProv) => void; onReload: () => Promise<void>;
}) {
  const promPct = promedioCol(filas.map((f) => pctHumProv(f.peso_humedo, f.peso_seco)));
  // Merma del lote = % promedio × Total neto húmedo (una sola aplicación al tonelaje real).
  const loteMerma = promPct != null ? round2(promPct / 100 * (Number(netoHumedoSum) || 0)) : 0;
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ background: '#9db8e0', color: '#13294b', fontWeight: 800, textAlign: 'center', padding: '.6rem', fontSize: '1rem', letterSpacing: '.02em' }}>Humedad Provisional</div>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.82rem', margin: 0 }}>
          <thead>
            <tr>
              <th>Peso (Gr) Húmedos</th><th>Peso (Gr) seco</th>
              <th style={{ textAlign: 'center' }}>% Humedad</th><th style={{ textAlign: 'center' }}>Merma peso H2O</th>
              {canWrite && <th></th>}
            </tr>
          </thead>
          <tbody>
            {!filas.length ? (
              <tr><td colSpan={canWrite ? 5 : 4} className="muted" style={{ textAlign: 'center' }}>Sin filas. Agregá con “+ Agregar Humedad Provisional”.</td></tr>
            ) : filas.map((f) => <HumedadProvRow key={f.id} fila={f} netoHumedoSum={netoHumedoSum} canWrite={canWrite} onBorrar={() => onBorrar(f)} onReload={onReload} />)}
          </tbody>
          {filas.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={2} style={{ fontWeight: 800 }}>Promedio del lote</td>
                <td className="mono" style={{ textAlign: 'center', fontWeight: 800 }}>{promPct != null ? `${n2(promPct)}%` : '0,00%'}</td>
                <td className="mono" style={{ textAlign: 'center', fontWeight: 800 }} title="% promedio × Total neto húmedo">{n2(loteMerma)}</td>
                {canWrite && <td></td>}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {canWrite && <div style={{ padding: '.6rem', textAlign: 'right' }}><button className="btn btn-sm btn-primary" onClick={onAgregar}>+ Agregar Humedad Provisional</button></div>}
    </div>
  );
}
function HumedadProvRow({ fila, netoHumedoSum, canWrite, onBorrar, onReload }: {
  fila: HumedadProv; netoHumedoSum: number; canWrite: boolean; onBorrar: () => void; onReload: () => Promise<void>;
}) {
  const save = async (patch: Partial<Pick<HumedadProv, 'peso_humedo' | 'peso_seco'>>) => {
    try { await actualizarHumedadProv(fila.id, patch); await onReload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error'); }
  };
  const pct = pctHumProv(fila.peso_humedo, fila.peso_seco);
  return (
    <tr>
      <NumCell value={fila.peso_humedo} canWrite={canWrite} onSave={(n) => void save({ peso_humedo: n })} />
      <NumCell value={fila.peso_seco} canWrite={canWrite} onSave={(n) => void save({ peso_seco: n })} />
      <td className="mono" style={{ textAlign: 'center' }} title="100 − (Peso seco ÷ Peso Húmedos) × 100">{pct != null ? `${n2(pct)}%` : '—'}</td>
      <td className="mono" style={{ textAlign: 'center' }} title="% Humedad × Total neto húmedo">{n2(mermaProv(fila.peso_humedo, fila.peso_seco, netoHumedoSum))}</td>
      {canWrite && <td style={{ textAlign: 'right' }}><button className="btn btn-sm btn-ghost" onClick={onBorrar} title="Borrar fila">🗑</button></td>}
    </tr>
  );
}

/* ───────────── Humedad Final ─────────────
   Merma peso H2O   = Peso (Kg) − Peso (Kg) recogido          (calculada, no se escribe)
   % Humedad final  = Merma peso H2O ÷ Peso (Kg) × 100        (calculada, no se escribe). */
const mermaFinal = (pesoKg: number | null, recogido: number | null) => (Number(pesoKg) || 0) - (Number(recogido) || 0);
const pctHumFinal = (pesoKg: number | null, recogido: number | null): number | null => {
  const h = Number(pesoKg) || 0;
  if (h === 0) return null;
  return mermaFinal(pesoKg, recogido) / h * 100;
};
function HumedadFinalCard({ filas, netoSeco, canWrite, onAgregar, onBorrar }: {
  filas: HumedadFinal[]; netoSeco: number; canWrite: boolean; onAgregar: () => void; onBorrar: (h: HumedadFinal) => void; onReload: () => Promise<void>;
}) {
  // UNA fila por procedencia (sync desde los pesos). Por procedencia:
  //   Peso (Kg) = neto HÚMEDO · Peso recogido = neto SECO · Merma = húmedo − seco.
  const pesoKgTotal = round2(netoSeco);                          // total neto seco (lo que entra a inventario)
  const sumHumedo = round2(sumaCol(filas.map((f) => f.peso_kg)));
  const sumRecogido = round2(sumaCol(filas.map((f) => f.peso_recogido)));
  const merma = mermaFinal(sumHumedo, sumRecogido);
  const pctFinal = pctHumFinal(sumHumedo, sumRecogido);
  const cols = canWrite ? 6 : 5;
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ background: '#cdddf3', color: '#13294b', fontWeight: 800, textAlign: 'center', padding: '.6rem', fontSize: '1rem', letterSpacing: '.02em' }}>Humedad Final</div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '.5rem .8rem', borderBottom: '1px solid var(--border, #2a2a2a)' }}>
        <span style={{ fontWeight: 700 }}>PESO (KG) <span className="muted" style={{ fontWeight: 400, fontSize: '.72rem' }}>(TOTAL NETO SECO)</span></span>
        <strong className="mono" style={{ fontSize: '1.05rem' }}>{n2(pesoKgTotal)}</strong>
      </div>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.82rem', margin: 0 }}>
          <thead>
            <tr>
              <th>Procedencia</th>
              <th style={{ textAlign: 'right' }}>Peso (Kg) <span className="muted" style={{ fontWeight: 400, fontSize: '.68rem' }}>(neto húmedo)</span></th>
              <th style={{ textAlign: 'right' }}>Peso (Kg) recogido <span className="muted" style={{ fontWeight: 400, fontSize: '.68rem' }}>(seco)</span></th>
              <th style={{ textAlign: 'center' }}>Merma peso H2O</th>
              <th style={{ textAlign: 'center' }}>% Humedad final</th>
              {canWrite && <th></th>}
            </tr>
          </thead>
          <tbody>
            {!filas.length ? (
              <tr><td colSpan={cols} className="muted" style={{ textAlign: 'center' }}>Sin datos. Cargá los pesos y usá «↻ Sincronizar desde pesos».</td></tr>
            ) : filas.map((f) => <HumedadFinalRow key={f.id} fila={f} canWrite={canWrite} onBorrar={() => onBorrar(f)} />)}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-around', gap: '.5rem', padding: '.55rem .8rem', borderTop: '1px solid var(--border, #2a2a2a)', fontSize: '.85rem' }}>
        <span>Merma peso H2O: <strong className="mono">{n2(merma)}</strong></span>
        <span>% Humedad final: <strong className="mono">{pctFinal != null ? `${n2(pctFinal)}%` : '0,00%'}</strong></span>
      </div>
      {canWrite && <div style={{ padding: '.6rem', textAlign: 'right' }}><button className="btn btn-sm btn-primary" onClick={onAgregar} title="Genera una fila por procedencia con su neto húmedo y seco">↻ Sincronizar desde pesos</button></div>}
    </div>
  );
}
function HumedadFinalRow({ fila, canWrite, onBorrar }: {
  fila: HumedadFinal; canWrite: boolean; onBorrar: () => void;
}) {
  // Por procedencia: Merma = neto húmedo − neto seco · % = Merma ÷ húmedo × 100.
  const merma = mermaFinal(fila.peso_kg, fila.peso_recogido);
  const pct = pctHumFinal(fila.peso_kg, fila.peso_recogido);
  return (
    <tr>
      <td style={{ fontWeight: 700, textTransform: 'uppercase' }}>{fila.procedencia || '—'}</td>
      <td className="mono" style={{ textAlign: 'right' }}>{n2(fila.peso_kg)}</td>
      <td className="mono" style={{ textAlign: 'right' }}>{n2(fila.peso_recogido)}</td>
      <td className="mono" style={{ textAlign: 'center' }} title="Neto húmedo − Peso recogido (seco)">{n2(merma)}</td>
      <td className="mono" style={{ textAlign: 'center' }} title="Merma ÷ neto húmedo × 100">{pct != null ? `${n2(pct)}%` : '—'}</td>
      {canWrite && <td style={{ textAlign: 'right' }}><button className="btn btn-sm btn-ghost" onClick={onBorrar} title="Borrar fila (se regenera al sincronizar)">🗑</button></td>}
    </tr>
  );
}

/* ───────────── Pesos (Pesaje): modal con dos tablas (húmedos / secos) ───────────── */
type RowDraft = { proc_h: string; peso_h: string; proc_s: string; peso_s: string; categoria_h: PesoModo; categoria_s: PesoModo; cant: string; solo_seco?: boolean };
/** Categorías por fila: en una misma corrida pueden convivir las 3. */
const PESO_MODES: Record<PesoModo, { label: string; factor: number }> = {
  bigbag: { label: 'BIG BAG', factor: 1.5 },
  saco:   { label: 'SACO',    factor: 0.06 },
  tobo:   { label: 'TOBO',    factor: 1 },
  hielo:  { label: 'BOLSA DE HIELO', factor: 0.03 },
};
const PESO_MODOS_ORDEN: PesoModo[] = ['bigbag', 'saco', 'tobo', 'hielo'];

function PesajeModal({ grupoId, pesaje, actor, miNombre, procedenciasSugeridas = [], procedenciasCat = [], onClose, onSaved }: {
  grupoId: string; pesaje: RecepcionPesaje | null; actor: string; miNombre: string; procedenciasSugeridas?: string[]; procedenciasCat?: RecepcionProcedencia[]; onClose: () => void; onSaved: () => void;
}) {
  const [rows, setRows] = useState<RowDraft[]>(() => (pesaje?.bigbags ?? []).map((b) => ({
    proc_h: b.proc_h ?? '', peso_h: numInput(b.peso_h),
    proc_s: b.proc_s ?? '', peso_s: numInput(b.peso_s),
    categoria_h: (b.categoria_h ?? b.categoria ?? 'bigbag') as PesoModo,
    categoria_s: (b.categoria_s ?? b.categoria ?? 'bigbag') as PesoModo,
    cant: b.cant == null ? '1' : String(b.cant),
    solo_seco: b.solo_seco,
  })));
  const [nota, setNota] = useState(pesaje?.nota ?? '');
  // Fecha del pesaje (día de la recepción): por defecto hoy o el día del pesaje editado;
  // se puede cargar/cambiar por un día desfasado.
  const [fecha, setFecha] = useState(() => (pesaje?.fecha ?? new Date().toISOString()).slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bigbags: PesajeBigbag[] = rows.map((r) => ({
    proc_h: r.proc_h.trim() || null, peso_h: parseNum(r.peso_h),
    proc_s: r.proc_s.trim() || null, peso_s: parseNum(r.peso_s),
    categoria_h: r.categoria_h, categoria_s: r.categoria_s,
    cant: (parseNum(r.cant) ?? 0) > 0 ? (parseNum(r.cant) as number) : 1,
    solo_seco: r.solo_seco,
  }));

  // Opciones del desplegable de PROCEDENCIA: catálogo + las ya usadas en este pesaje que
  // aún no estén en el catálogo (para no perder procedencias previas de datos viejos).
  const procOpciones: Array<{ nombre: string; color: string | null }> = (() => {
    const cat = procedenciasCat.map((p) => ({ nombre: p.nombre.trim().toUpperCase(), color: p.color ?? null }));
    const catNames = new Set(cat.map((c) => c.nombre));
    const extras = Array.from(new Set([
      ...procedenciasSugeridas,
      ...rows.flatMap((r) => [r.proc_h.trim().toUpperCase(), r.proc_s.trim().toUpperCase()]),
    ].filter(Boolean))).filter((n) => !catNames.has(n)).map((nombre) => ({ nombre, color: null as string | null }));
    return [...cat, ...extras];
  })();

  const addBigbag = (soloSeco: boolean) => setRows((rs) => [...rs, { proc_h: '', peso_h: '', proc_s: '', peso_s: '', categoria_h: 'bigbag', categoria_s: 'bigbag', cant: '1', solo_seco: soloSeco }]);
  const removeRow = (i: number) => setRows((rs) => rs.filter((_, j) => j !== i));
  const setCell = (i: number, key: 'proc_h' | 'peso_h' | 'proc_s' | 'peso_s', val: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [key]: val } : r)));
  // Categoría independiente por lado (húmedo/seco): no van enlazadas.
  const setCat = (i: number, lado: 'h' | 's', cat: PesoModo) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [lado === 'h' ? 'categoria_h' : 'categoria_s']: cat } : r)));
  const setCant = (i: number, val: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, cant: val } : r)));

  async function guardar() {
    setError(null); setSaving(true);
    try {
      // Día desfasado: se guarda a mediodía local (evita que la zona horaria corra la fecha).
      const fechaIso = fecha ? new Date(`${fecha}T12:00:00`).toISOString() : new Date().toISOString();
      const dia = diaVE(fechaIso);
      if (pesaje) await actualizarPesaje(pesaje.id, { bigbags, nota, fecha: fechaIso }, { actor, actorName: miNombre });
      else await crearPesaje({ grupo_id: grupoId, bigbags, nota, fecha: fechaIso }, actor, miNombre);
      toast(`PESOS GUARDADOS DÍA ${dia}`, 'success');
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); setSaving(false); }
  }

  const footer = (
    <>
      <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cerrar</button>
      <button className="btn btn-primary" onClick={() => void guardar()} disabled={saving}>{saving ? 'Guardando…' : 'GUARDAR PESOS'}</button>
    </>
  );

  return (
    <Modal title={pesaje ? `⚖ PESOS GUARDADOS DÍA ${diaVE(pesaje.fecha)}` : '⚖ Añadir pesos — Pesaje'} size="xl" onClose={onClose} footer={footer}>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}
      <div className="form-row" style={{ maxWidth: 240, marginBottom: '.6rem' }}>
        <label>Fecha del pesaje <span className="muted" style={{ fontWeight: 400 }}>(día de la recepción)</span></label>
        <input className="input" type="date" value={fecha} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setFecha(e.target.value)} />
        {fecha && fecha !== new Date().toISOString().slice(0, 10) && (
          <small className="hint muted" style={{ marginTop: '.25rem' }}>📅 Se guardará con fecha <strong>{diaVE(`${fecha}T12:00:00`)}</strong> (día desfasado).</small>
        )}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', marginBottom: '.6rem' }}>
        <span className="muted" style={{ fontSize: '.8rem' }}>Cada fila lleva su <strong>categoría</strong> (BIG BAG ×1,5 · SACO ×0,06 · TOBO ×1 · BOLSA DE HIELO ×0,03) y su <strong>cantidad</strong>. DESCUENTO = −Σ (factor × cantidad) de cada fila con peso (ej. 7 big bags → −1,5×7) · TOTAL NETO = suma de pesos + DESCUENTO.</span>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <button className="btn btn-sm btn-ghost" onClick={() => addBigbag(false)}>+ Añadir húmedo y seco</button>
          <button className="btn btn-sm btn-primary" onClick={() => addBigbag(true)}>+ Añadir solo peso seco</button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1rem' }}>
        <PesajeTabla titulo="PESOS HÚMEDOS" bg="#9db8e0" rows={rows} lado="h" opciones={procOpciones}
          bigBag={bigBagLado(bigbags, 'h')} totalNeto={totalNetoLado(bigbags, 'h')} subtotales={netoPorProcedencia(bigbags, 'h')} onCell={setCell} onCat={(i, cat) => setCat(i, 'h', cat)} onCant={setCant} onRemove={removeRow} />
        <PesajeTabla titulo="PESOS SECOS" bg="#cdddf3" rows={rows} lado="s" opciones={procOpciones}
          bigBag={bigBagLado(bigbags, 's')} totalNeto={totalNetoLado(bigbags, 's')} subtotales={netoPorProcedencia(bigbags, 's')} onCell={setCell} onCat={(i, cat) => setCat(i, 's', cat)} onCant={setCant} onRemove={removeRow} />
      </div>
      <div className="form-row" style={{ marginTop: '.85rem' }}>
        <label>Nota <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
        <textarea className="input" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Observaciones del pesaje…" />
      </div>
    </Modal>
  );
}

function PesajeTabla({ titulo, bg, rows, lado, bigBag, totalNeto, subtotales, opciones, onCell, onCat, onCant, onRemove }: {
  titulo: string; bg: string; rows: RowDraft[]; lado: 'h' | 's';
  bigBag: number; totalNeto: number;
  /** Peso final neto por procedencia (A, B, …) para mostrar el subtotal. */
  subtotales?: Map<string, number>;
  /** Opciones del desplegable de procedencia (catálogo + usadas), con color. */
  opciones?: Array<{ nombre: string; color: string | null }>;
  onCell: (i: number, key: 'proc_h' | 'peso_h' | 'proc_s' | 'peso_s', val: string) => void;
  onCat: (i: number, cat: PesoModo) => void; onCant: (i: number, val: string) => void; onRemove: (i: number) => void;
}) {
  const procKey = lado === 'h' ? 'proc_h' as const : 'proc_s' as const;
  const pesoKey = lado === 'h' ? 'peso_h' as const : 'peso_s' as const;
  const catKey = lado === 'h' ? 'categoria_h' as const : 'categoria_s' as const;
  const filasVisibles = rows.map((row, index) => ({ row, index })).filter(({ row }) => lado === 's' || !row.solo_seco);
  const subs = Array.from(subtotales?.entries() ?? []).sort((a, b) => a[0].localeCompare(b[0]));
  const colorDe = (n: string) => opciones?.find((o) => o.nombre === n)?.color ?? null;
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ background: bg, color: '#13294b', fontWeight: 800, textAlign: 'center', padding: '.55rem', letterSpacing: '.04em' }}>{titulo}</div>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.82rem', margin: 0 }}>
          <thead><tr><th style={{ width: 44, textAlign: 'center' }}>ITEM</th><th>PROCEDENCIA</th><th style={{ textAlign: 'right' }}>PESO</th><th style={{ textAlign: 'center' }}>CATEGORÍA</th><th style={{ textAlign: 'center' }}>CANT.</th><th></th></tr></thead>
          <tbody>
            {!filasVisibles.length ? (
              <tr><td colSpan={6} className="muted" style={{ textAlign: 'center' }}>Sin pesos.</td></tr>
            ) : filasVisibles.map(({ row: r, index: i }) => (
              <tr key={i}>
                <td className="mono" style={{ textAlign: 'center', color: 'var(--muted, #8a8a8a)', fontWeight: 700 }} title="Item automático (por sistema)">{i + 1}</td>
                <td style={{ padding: 2 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, flexShrink: 0, background: colorDe(r[procKey]) ?? 'transparent', border: colorDe(r[procKey]) ? 'none' : '1px dashed var(--border,#3a3a3a)' }} />
                    <select className="select" style={{ padding: '.2rem .3rem', fontSize: '.8rem', textTransform: 'uppercase', width: '100%' }} value={r[procKey]} onChange={(e) => onCell(i, procKey, e.target.value)}>
                      <option value="">— procedencia —</option>
                      {opciones?.map((o) => <option key={o.nombre} value={o.nombre}>{o.nombre}</option>)}
                      {r[procKey] && !opciones?.some((o) => o.nombre === r[procKey].trim().toUpperCase()) && <option value={r[procKey]}>{r[procKey]}</option>}
                    </select>
                  </div>
                </td>
                <td style={{ padding: 2 }}><input className="input mono" style={{ width: 96, textAlign: 'right', padding: '.2rem .3rem' }} inputMode="decimal" value={r[pesoKey]} onChange={(e) => onCell(i, pesoKey, e.target.value)} placeholder="0,00" /></td>
                <td style={{ padding: 2 }}>
                  <select className="select" style={{ padding: '.2rem .3rem', fontSize: '.78rem' }} value={r[catKey]} onChange={(e) => onCat(i, e.target.value as PesoModo)}>
                    {PESO_MODOS_ORDEN.map((m) => <option key={m} value={m}>{PESO_MODES[m].label}</option>)}
                  </select>
                </td>
                <td style={{ padding: 2 }}><input className="input mono" style={{ width: 56, textAlign: 'center', padding: '.2rem .3rem' }} inputMode="numeric" value={r.cant} onChange={(e) => onCant(i, e.target.value)} placeholder="1" title="Cantidad de la categoría (ej. 7 big bags)" /></td>
                <td style={{ textAlign: 'right' }}><button className="btn btn-sm btn-ghost" onClick={() => onRemove(i)} title="Quitar peso">✕</button></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {/* Peso FINAL por procedencia (misma fórmula: Σ peso − factor×cant de esa procedencia). */}
            {subs.map(([proc, neto]) => (
              <tr key={`sub-${proc}`} style={{ background: 'rgba(148,163,184,0.08)' }}>
                <td></td>
                <td style={{ fontWeight: 700, textTransform: 'uppercase' }} title="Peso final neto de esta procedencia">{proc}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(neto)}</td>
                <td className="muted" style={{ fontSize: '.72rem' }}>final procedencia</td>
                <td></td>
                <td></td>
              </tr>
            ))}
            <tr>
              <td></td>
              <td></td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 800, color: 'var(--danger, #e5484d)' }}>{n2(bigBag)}</td>
              <td style={{ fontWeight: 800, color: 'var(--danger, #e5484d)' }}>DESCUENTO</td>
              <td></td>
              <td></td>
            </tr>
            <tr>
              <td></td>
              <td></td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(totalNeto)}</td>
              <td style={{ fontWeight: 800 }}>TOTAL NETO</td>
              <td></td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/* ───────────── Conciliación de Centros de Acopio (todo dentro del modal) ───────────── */
const ROJO = 'var(--danger, #e5484d)';
const VERDE = 'var(--success, #30a46c)';

function ConciliacionModal({ numeroActual, grupoId, conciliaciones, recepciones, canWrite, actor, miNombre, netoSecoSum, netoHumedoSum, subtotalesProc, onReload, onClose, confirmar }: {
  numeroActual: number | null;
  grupoId: string; conciliaciones: RecepcionConciliacion[]; recepciones: Recepcion[]; canWrite: boolean; actor: string; miNombre: string;
  netoSecoSum: number; netoHumedoSum: number; subtotalesProc: Array<{ proc: string; kg: number }>;
  onReload: () => Promise<void>; onClose: () => void;
  confirmar: (c: { message: string; onConfirm: () => void; confirmText?: string; danger?: boolean; success?: boolean } | null) => void;
}) {
  const [editor, setEditor] = useState<RecepcionConciliacion | 'nueva' | null>(null);
  const nextNum = numeroDocumentoRecepcion(numeroActual, conciliaciones);

  if (editor) {
    return (
      <ConciliacionEditorModal grupoId={grupoId} conciliacion={editor === 'nueva' ? null : editor} recepciones={recepciones}
        defaultNumero={nextNum} actor={actor} miNombre={miNombre} canWrite={canWrite} netoSecoSum={netoSecoSum} netoHumedoSum={netoHumedoSum} subtotalesProc={subtotalesProc}
        onCancel={() => setEditor(null)} onSaved={async () => { setEditor(null); await onReload(); }} />
    );
  }

  function borrar(c: RecepcionConciliacion) {
    confirmar({ message: `¿Borrar la conciliación N° ${c.numero}?`, onConfirm: async () => {
      confirmar(null);
      try { await eliminarConciliacion(c.id); await onReload(); toast('Conciliación borrada', 'success'); }
      catch (e) { toast(e instanceof Error ? e.message : 'No se pudo borrar', 'error'); }
    } });
  }

  return (
    <Modal title="⚖ Conciliación de Centros de Acopio" size="xl" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        {canWrite && <button className="btn btn-primary" onClick={() => setEditor('nueva')}>+ Nueva conciliación</button>}
      </>
    }>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th style={{ width: 110 }}>N° Recepción</th><th>Fecha</th><th style={{ textAlign: 'right' }}>Reportado (Kg)</th><th style={{ textAlign: 'right' }}>Kg No Llegó</th><th style={{ textAlign: 'right' }}>% no llegó</th>{canWrite && <th></th>}</tr></thead>
          <tbody>
            {!conciliaciones.length ? (
              <tr><td colSpan={canWrite ? 6 : 5}><EmptyState message="Sin conciliaciones. Usá «+ Nueva conciliación»." icon="⚖" /></td></tr>
            ) : conciliaciones.map((c) => (
              <tr key={c.id} style={{ cursor: canWrite ? 'pointer' : undefined }} onClick={canWrite ? () => setEditor(c) : undefined} title={canWrite ? 'Ver / editar' : undefined}>
                <td className="mono"><strong>N° {c.numero}</strong></td>
                <td className="muted">{dateTime(c.fecha)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(c.total_reportado ?? 0)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: ROJO }}>{n2(c.kg_no_llego ?? 0)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: ROJO }}>{c.pct_no_llego != null ? `${n2(c.pct_no_llego)}%` : '—'}</td>
                {canWrite && (
                  <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    <button className="btn btn-sm btn-ghost" onClick={() => setEditor(c)} title="Ver / editar">✎</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => borrar(c)} title="Borrar">🗑</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

/** Fila editable de un centro en la conciliación (con soporte de resguardo). */
type CentroRow = { nombre: string; saldo: string; categoria: '' | 'resguardo'; entra: boolean; almacen: string; movId: string | null };

/** Mini-formulario inline para crear un almacén nuevo (se sincroniza con el inventario REAL). */
function InlineAlmacen({ onCrear, onCancel }: { onCrear: (nombre: string) => void; onCancel: () => void }) {
  const [nombre, setNombre] = useState('');
  return (
    <span style={{ display: 'inline-flex', gap: '.3rem', alignItems: 'center' }}>
      <input className="input" autoFocus style={{ padding: '.2rem .3rem', fontSize: '.8rem', minWidth: 160, textTransform: 'uppercase' }}
        value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre del almacén"
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onCrear(nombre); } if (e.key === 'Escape') onCancel(); }} />
      <button className="btn btn-sm btn-primary" onClick={() => onCrear(nombre)} disabled={!nombre.trim()}>Crear</button>
      <button className="btn btn-sm btn-ghost" onClick={onCancel}>✕</button>
    </span>
  );
}

function ConciliacionEditorModal({ grupoId, conciliacion, recepciones, defaultNumero, actor, miNombre, canWrite, netoSecoSum, netoHumedoSum, subtotalesProc, onCancel, onSaved }: {
  grupoId: string; conciliacion: RecepcionConciliacion | null; recepciones: Recepcion[]; defaultNumero: number;
  actor: string; miNombre: string; canWrite: boolean; netoSecoSum: number; netoHumedoSum: number; subtotalesProc: Array<{ proc: string; kg: number }>; onCancel: () => void; onSaved: () => void;
}) {
  const [numero, setNumero] = useState(String(conciliacion?.numero ?? defaultNumero));
  const [fecha, setFecha] = useState(() => fechaRecepcionInput(conciliacion?.fecha ?? new Date().toISOString()));
  const [centros, setCentros] = useState<CentroRow[]>(() =>
    conciliacion
      ? conciliacion.centros.map((c) => ({
          nombre: c.nombre ?? '', saldo: numInput(c.saldo_kg),
          categoria: c.categoria === 'resguardo' ? 'resguardo' : '',
          entra: !!c.entra_inventario, almacen: c.almacen ?? '', movId: c.inventario_mov_id ?? null,
        }))
      : recepciones.map((r) => ({
          nombre: r.centro_nombre || r.procedencia || '', saldo: numInput(r.peso_kg),
          categoria: '' as const, entra: false, almacen: '', movId: null,
        })));
  // Peso Kg Total = "lo que llegó / pesado" → neto HÚMEDO recepcionado (Σ pesajes),
  // no el neto seco. En una conciliación NUEVA arranca con ese húmedo (editable).
  const [pesoTotal, setPesoTotal] = useState(
    conciliacion?.peso_kg_total != null ? numInput(conciliacion.peso_kg_total)
    : netoHumedoSum > 0 ? numInput(round2(netoHumedoSum)) : '');
  const [bolsas, setBolsas] = useState(numInput(conciliacion?.kg_peso_bolsas));
  const [muestras, setMuestras] = useState(numInput(conciliacion?.muestras_laboratorio));
  const [nota, setNota] = useState(conciliacion?.nota ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Almacenes para los resguardos que entran al inventario (con alta inline).
  const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
  const [nuevoAlm, setNuevoAlm] = useState<number | null>(null);  // índice de fila creando almacén
  const cargarAlmacenes = useCallback(() => { listAlmacenes().then(setAlmacenes).catch(() => { /* RLS/red */ }); }, []);
  useEffect(() => { cargarAlmacenes(); }, [cargarAlmacenes]);

  // Neto seco (Σ vivo de los pesajes). Entra al inventario al CERRAR la recepción.
  const netoSeco = netoSecoSum;

  const centrosParsed: CentroConcil[] = centros.map((c) => {
    const esResg = c.categoria === 'resguardo';
    return {
      nombre: c.nombre.trim() || null, saldo_kg: parseNum(c.saldo),
      categoria: esResg ? 'resguardo' : null,
      entra_inventario: esResg ? c.entra : false,
      almacen: esResg && c.entra ? (c.almacen || null) : null,
      inventario_mov_id: c.movId,
    };
  });
  const totalReportado = totalReportadoConcil(centrosParsed);
  const kgFaltante = kgFaltanteConcil(parseNum(pesoTotal), totalReportado);
  const kgNoLlego = kgNoLlegoConcil(kgFaltante, parseNum(bolsas), parseNum(muestras));
  const pctNoLlego = pctNoLlegoConcil(kgNoLlego, totalReportado);

  const addCentro = () => setCentros((cs) => [...cs, { nombre: '', saldo: '', categoria: '', entra: false, almacen: '', movId: null }]);
  const removeCentro = (i: number) => setCentros((cs) => cs.filter((_, j) => j !== i));
  const setCentroRow = (i: number, patch: Partial<CentroRow>) => setCentros((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  async function crearAlmacenInline(i: number, nombre: string) {
    const n = nombre.trim();
    if (!n) return;
    try {
      const a = await crearAlmacen({ nombre: n }, actor);
      cargarAlmacenes();
      setCentroRow(i, { almacen: a.nombre });
      setNuevoAlm(null);
      toast(`Almacén «${a.nombre}» creado`, 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo crear el almacén', 'error'); }
  }
  async function guardar() {
    setError(null);
    const numN = Math.floor(Number(numero) || 0);
    if (numN <= 0) { setError('Indicá el número de la recepción.'); return; }
    // Resguardo que entra al inventario sin almacén: no se puede ingresar.
    if (centrosParsed.some((c) => c.categoria === 'resguardo' && c.entra_inventario && !c.almacen)) {
      setError('Elegí el almacén destino de los resguardos que entran al inventario.'); return;
    }
    if ((!conciliacion || numN !== conciliacion.numero) && !window.confirm(`¿Guardar la conciliación como recepción N.º ${numN}?`)) return;
    setSaving(true);
    try {
      // El neto seco YA NO entra desde la conciliación: entra al CERRAR la recepción.
      const input = { grupo_id: grupoId, numero: numN, fecha: fechaRecepcionIso(fecha, conciliacion?.fecha), centros: centrosParsed, peso_kg_total: parseNum(pesoTotal), kg_peso_bolsas: parseNum(bolsas), muestras_laboratorio: parseNum(muestras), tasa: null, almacen_neto: null, nota };
      if (conciliacion) await actualizarConciliacion(conciliacion.id, input, actor, miNombre);
      else await crearConciliacion(input, actor, miNombre);
      toast('Conciliación guardada', 'success');
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); setSaving(false); }
  }

  // Fila del resumen (valor a la izquierda, etiqueta a la derecha; como el Excel).
  const filaResumen = (valor: ReactNode, etiqueta: string, opts?: { rojo?: boolean; verde?: boolean; bold?: boolean }) => {
    const color = opts?.rojo ? ROJO : opts?.verde ? VERDE : undefined;
    const fuerte = opts?.bold || opts?.rojo || opts?.verde;
    return (
      <tr>
        <td className="mono" style={{ textAlign: 'right', width: 180, fontWeight: fuerte ? 800 : 600, color }}>{valor}</td>
        <td style={{ fontWeight: fuerte ? 800 : 600, color }}>{etiqueta}</td>
      </tr>
    );
  };

  return (
    <Modal title={conciliacion ? `⚖ Conciliación N° ${conciliacion.numero}` : '⚖ Nueva conciliación'} size="xl" onClose={onCancel} footer={
      <>
        <button className="btn btn-ghost" onClick={onCancel} disabled={saving}>← Volver</button>
        {canWrite && <button className="btn btn-primary" onClick={() => void guardar()} disabled={saving}>{saving ? 'Guardando…' : 'GUARDAR CONCILIACIÓN'}</button>}
      </>
    }>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}

      <div className="form-grid" style={{ marginBottom: '.8rem' }}>
        <div className="form-row" style={{ maxWidth: 240 }}>
          <label>N° de Recepción</label>
          <input className="input mono" type="number" min={1} value={numero} onChange={(e) => setNumero(e.target.value)} disabled={!canWrite} placeholder="1" />
        </div>
        <div className="form-row" style={{ maxWidth: 260 }}>
          <label>Fecha y hora de conciliación</label>
          <input className="input" type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} disabled={!canWrite} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1rem', alignItems: 'start' }}>
        {/* Centros de Acopio (saldos) */}
        <div className="card" style={{ padding: 0, overflow: 'hidden', margin: 0 }}>
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '.55rem .7rem', margin: 0 }}>
            <span>Centros de Acopio</span>
            {canWrite && <button className="btn btn-sm btn-ghost" onClick={addCentro}>+ Añadir centro</button>}
          </div>
          <div className="table-wrap">
            <table className="table" style={{ fontSize: '.82rem', margin: 0 }}>
              <thead><tr><th style={{ textAlign: 'right', width: 110 }}>Saldo (Kg)</th><th>Centro de Acopio</th><th style={{ width: 120 }}>Categoría</th>{canWrite && <th></th>}</tr></thead>
              <tbody>
                {!centros.length ? (
                  <tr><td colSpan={canWrite ? 4 : 3} className="muted" style={{ textAlign: 'center' }}>Sin centros. Usá «+ Añadir centro».</td></tr>
                ) : centros.map((c, i) => {
                  const esResg = c.categoria === 'resguardo';
                  const ingresado = !!c.movId;
                  return (
                  <Fragment key={i}>
                    <tr>
                      <td style={{ padding: 2 }}><input className="input mono" style={{ width: 100, textAlign: 'right', padding: '.2rem .3rem' }} inputMode="decimal" value={c.saldo} onChange={(e) => setCentroRow(i, { saldo: e.target.value })} disabled={!canWrite} placeholder="0,00" /></td>
                      <td style={{ padding: 2 }}><input className="input" style={{ padding: '.2rem .35rem', textTransform: 'uppercase' }} value={c.nombre} onChange={(e) => setCentroRow(i, { nombre: e.target.value })} disabled={!canWrite} placeholder="P-MGG04- A LOS PIJIGUAOS" /></td>
                      <td style={{ padding: 2 }}>
                        <select className="select" style={{ padding: '.2rem .3rem', fontSize: '.8rem' }} value={c.categoria}
                          onChange={(e) => setCentroRow(i, { categoria: e.target.value as CentroRow['categoria'], ...(e.target.value !== 'resguardo' ? { entra: false } : {}) })}
                          disabled={!canWrite || ingresado}>
                          <option value="">Normal</option>
                          <option value="resguardo">RESGUARDO</option>
                        </select>
                      </td>
                      {canWrite && <td style={{ textAlign: 'right' }}><button className="btn btn-sm btn-ghost" onClick={() => removeCentro(i)} title="Quitar" disabled={ingresado}>✕</button></td>}
                    </tr>
                    {esResg && (
                      <tr>
                        <td colSpan={canWrite ? 4 : 3} style={{ background: 'var(--bg-1)', borderTop: 'none', padding: '.35rem .6rem' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem .8rem', alignItems: 'center', fontSize: '.8rem' }}>
                            <strong style={{ color: ROJO }}>🔒 Resguardo</strong>
                            <span className="muted">no suma · se RESTA del total</span>
                            {ingresado ? (
                              <span className="badge" style={{ background: 'var(--success)', color: '#fff' }}>✓ Ingresado al inventario (sin tasa)</span>
                            ) : (
                              <>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '.3rem', margin: 0 }}>
                                  <input type="checkbox" checked={c.entra} onChange={(e) => setCentroRow(i, { entra: e.target.checked })} disabled={!canWrite} />
                                  ¿Entra al inventario REAL? <span className="muted">(sin tasa)</span>
                                </label>
                                {c.entra && (nuevoAlm === i ? (
                                  <InlineAlmacen onCrear={(n) => void crearAlmacenInline(i, n)} onCancel={() => setNuevoAlm(null)} />
                                ) : (
                                  <>
                                    <AlmacenSelectAgrupado value={c.almacen} onChange={(n) => setCentroRow(i, { almacen: n })} almacenes={almacenes} style={{ minWidth: 180, padding: '.2rem .3rem', fontSize: '.8rem' }} disabled={!canWrite} />
                                    {canWrite && <button className="btn btn-sm btn-ghost" onClick={() => setNuevoAlm(i)} title="Crear almacén">+ nuevo almacén</button>}
                                  </>
                                ))}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Resumen / cálculos */}
        <div className="card" style={{ padding: 0, overflow: 'hidden', margin: 0 }}>
          <div className="card-title" style={{ padding: '.55rem .7rem', margin: 0 }}>Resumen</div>
          <div className="table-wrap">
            <table className="table" style={{ fontSize: '.85rem', margin: 0 }}>
              <tbody>
                <tr>
                  <td style={{ width: 180, padding: 2 }}><input className="input mono" style={{ width: '100%', textAlign: 'right', padding: '.2rem .3rem' }} inputMode="decimal" value={pesoTotal} onChange={(e) => setPesoTotal(e.target.value)} disabled={!canWrite} placeholder="Peso Kg Total" /></td>
                  <td style={{ fontWeight: 600 }}>Peso Kg Total <span className="muted" style={{ fontWeight: 400 }}>(lo que llegó / pesado)</span></td>
                </tr>
                {filaResumen(n2(totalReportado), 'Kg Reportado por Centros de Acopio', { bold: true })}
                {/* Kg Faltante = Peso Kg Total − Kg Reportado. Negativo (faltó) → rojo · Positivo (a favor) → verde. */}
                {kgFaltante < 0
                  ? filaResumen(n2(kgFaltante), 'Kg Faltante', { rojo: true })
                  : filaResumen(n2(kgFaltante), 'Kg a favor', { verde: true })}
                <tr>
                  <td style={{ width: 180, padding: 2 }}><input className="input mono" style={{ width: '100%', textAlign: 'right', padding: '.2rem .3rem' }} inputMode="decimal" value={bolsas} onChange={(e) => setBolsas(e.target.value)} disabled={!canWrite} placeholder="0,00" /></td>
                  <td style={{ fontWeight: 600 }}>Kg Peso de Bolsas</td>
                </tr>
                <tr>
                  <td style={{ width: 180, padding: 2 }}><input className="input mono" style={{ width: '100%', textAlign: 'right', padding: '.2rem .3rem' }} inputMode="decimal" value={muestras} onChange={(e) => setMuestras(e.target.value)} disabled={!canWrite} placeholder="0,00" /></td>
                  <td style={{ fontWeight: 600 }}>Muestras tomadas por Laboratorio MGG</td>
                </tr>
                {/* Kg No Llegó = −Faltante − Bolsas − Muestras. Negativo → sobró (KG A FAVOR, verde) · Positivo → faltó (KG FALTANTES, rojo). */}
                {kgNoLlego < 0
                  ? filaResumen(n2(Math.abs(kgNoLlego)), 'KG A FAVOR', { verde: true })
                  : filaResumen(n2(kgNoLlego), 'KG FALTANTES', { rojo: true })}
                {filaResumen(pctNoLlego != null ? `${n2(Math.abs(pctNoLlego))}%` : '—', '% de lo que no llegó (descontando bolsas y muestras)', kgNoLlego < 0 ? { verde: true } : { rojo: true })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* TOTAL NETO seco → entra al inventario al CERRAR la recepción (tasa final de Totales) */}
      <div className="card" style={{ marginTop: '.85rem', borderColor: 'rgba(255,138,0,.4)' }}>
        <div className="card-title" style={{ margin: '0 0 .5rem' }}>🪙 TOTAL NETO seco (Σ pesajes)</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.6rem 1.2rem', alignItems: 'flex-end' }}>
          <div>
            <div className="muted" style={{ fontSize: '.72rem' }}>TOTAL NETO seco</div>
            <div className="mono" style={{ fontWeight: 800, fontSize: '1.05rem' }}>{n2(netoSeco)} Kg</div>
          </div>
          {subtotalesProc.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem', alignItems: 'flex-end' }}>
              {subtotalesProc.map((s) => (
                <div key={s.proc} className="mono" style={{ fontSize: '.78rem', border: '1px solid var(--border,#3a3a3a)', borderRadius: 6, padding: '.15rem .5rem' }}>
                  <span className="muted" style={{ fontWeight: 600 }}>{s.proc}</span> · <strong>{n2(s.kg)} Kg</strong>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="muted" style={{ fontSize: '.74rem', marginTop: '.4rem' }}>
          Este neto seco entra al inventario como <strong>CASITERITA</strong> al <strong>🔒 Cerrar la recepción</strong>, valuado a la <strong>Tasa final</strong> de Totales y en el <strong>almacén / subalmacén</strong> que asignás en el cierre (los resguardos no se ven afectados).
        </div>
      </div>

      <div className="form-row" style={{ marginTop: '.85rem' }}>
        <label>Nota <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
        <textarea className="input" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} disabled={!canWrite} placeholder="Observaciones de la conciliación…" />
      </div>
    </Modal>
  );
}

/* ───────────── Totales · PROMEDIO DE PRECIO DE COMPRA (todo dentro del modal) ───────────── */

/* Desglose 50/50 (MGG ↔ socio) para las recepciones COMPARTIDAS (las de "EL BURRO").
   Solo PRESENTACIÓN: parte el total en dos mitades. La tasa (un ratio) NO cambia, así
   que se repite en las tres filas; solo los Kg y el valor se dividen. */
function DesgloseKgTotal({ kg, tasa, valor }: { kg: number; tasa: number | null; valor: number }) {
  const medioKg = kg / 2;
  const medioValor = valor / 2;
  const tasaTxt = tasa != null ? `$ ${n2(tasa)}` : '—';
  const fila = (pct: string, k: number, v: number, socio: string, total = false) => (
    <tr style={total ? { borderTop: '2px solid var(--border-strong, #888)' } : undefined}>
      <td className="mono" style={{ fontWeight: total ? 800 : undefined }}>{pct}</td>
      <td className="mono" style={{ textAlign: 'right', fontWeight: total ? 800 : undefined }}>{n2(k)}</td>
      <td className="mono" style={{ textAlign: 'right', fontWeight: total ? 800 : undefined }}>{tasaTxt}</td>
      <td className="mono" style={{ textAlign: 'right', fontWeight: total ? 800 : undefined }}>{n2(v)}</td>
      <td style={{ fontWeight: total ? 800 : 700 }}>{socio}</td>
    </tr>
  );
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden', margin: '1rem 0 0' }}>
      <div className="card-title" style={{ padding: '.55rem .7rem', margin: 0 }}>DESGLOSE DE KG TOTAL</div>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem', margin: 0 }}>
          <thead><tr><th style={{ width: 80 }}>%</th><th style={{ textAlign: 'right', width: 150 }}>Kg</th><th style={{ textAlign: 'right', width: 130 }}>Tasa</th><th style={{ textAlign: 'right', width: 160 }}>Valor</th><th>Socio</th></tr></thead>
          <tbody>
            {fila('50%', medioKg, medioValor, 'MGG')}
            {fila('50%', medioKg, medioValor, SOCIO_COMPARTIDO)}
            {fila('100%', kg, valor, 'TOTAL', true)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TotalesModal({ numeroActual, grupoId, grupoNombre, totales, recepciones, canWrite, actor, miNombre, netoSecoSum, netoHumedoSum, subtotalesProc, mermaHumProv, mermaHumFinal, onReload, onClose, confirmar }: {
  numeroActual: number | null;
  grupoId: string; grupoNombre: string; totales: RecepcionTotales[]; recepciones: Recepcion[]; canWrite: boolean; actor: string; miNombre: string;
  netoSecoSum: number; netoHumedoSum: number; subtotalesProc: Array<{ proc: string; kg: number }>;
  mermaHumProv: number; mermaHumFinal: number;
  onReload: () => Promise<void>; onClose: () => void;
  confirmar: (c: { message: string; onConfirm: () => void; confirmText?: string; danger?: boolean; success?: boolean } | null) => void;
}) {
  const [editor, setEditor] = useState<RecepcionTotales | 'nuevo' | null>(null);
  const nextNum = numeroDocumentoRecepcion(numeroActual, totales);

  if (editor) {
    return (
      <TotalesEditorModal grupoId={grupoId} grupoNombre={grupoNombre} totales={editor === 'nuevo' ? null : editor} recepciones={recepciones}
        defaultNumero={nextNum} actor={actor} miNombre={miNombre} canWrite={canWrite} netoSecoSum={netoSecoSum} netoHumedoSum={netoHumedoSum} subtotalesProc={subtotalesProc}
        mermaHumProv={mermaHumProv} mermaHumFinal={mermaHumFinal}
        onCancel={() => setEditor(null)} onSaved={async () => { setEditor(null); await onReload(); }} />
    );
  }

  function borrar(t: RecepcionTotales) {
    confirmar({ message: `¿Borrar los totales N° ${t.numero}?`, onConfirm: async () => {
      confirmar(null);
      try { await eliminarTotales(t.id); await onReload(); toast('Totales borrados', 'success'); }
      catch (e) { toast(e instanceof Error ? e.message : 'No se pudo borrar', 'error'); }
    } });
  }

  return (
    <Modal title="Σ Totales · Promedio de precio de compra" size="xl" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        {canWrite && <button className="btn btn-primary" onClick={() => setEditor('nuevo')}>+ Nuevos totales</button>}
      </>
    }>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th style={{ width: 110 }}>N° Recepción</th><th>Fecha</th><th style={{ textAlign: 'right' }}>Total SnO2</th><th style={{ textAlign: 'right' }}>Tasa recep.</th><th style={{ textAlign: 'right' }}>Total Moneda</th>{canWrite && <th></th>}</tr></thead>
          <tbody>
            {!totales.length ? (
              <tr><td colSpan={canWrite ? 6 : 5}><EmptyState message="Sin totales. Usá «+ Nuevos totales»." icon="Σ" /></td></tr>
            ) : totales.map((t) => (
              <tr key={t.id} style={{ cursor: canWrite ? 'pointer' : undefined }} onClick={canWrite ? () => setEditor(t) : undefined} title={canWrite ? 'Ver / editar' : undefined}>
                <td className="mono"><strong>N° {t.numero}</strong></td>
                <td className="muted">{dateTime(t.fecha)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(t.total_sno2 ?? 0)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>$ {n2(t.tasa_recepcionada)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(t.total_moneda ?? 0)}</td>
                {canWrite && (
                  <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    <button className="btn btn-sm btn-ghost" onClick={() => setEditor(t)} title="Ver / editar">✎</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => borrar(t)} title="Borrar">🗑</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Recepciones COMPARTIDAS ("EL BURRO"): desglose 50/50 (MGG ↔ socio) de los últimos totales. */}
      {esRecepcionCompartida(grupoNombre) && totales[0] && (
        <DesgloseKgTotal
          kg={Number(totales[0].total_sno2_final ?? 0)}
          tasa={totales[0].tasa_final ?? null}
          valor={Number(totales[0].total_moneda_final ?? 0)}
        />
      )}
    </Modal>
  );
}

function TotalesEditorModal({ grupoId, grupoNombre, totales, recepciones, defaultNumero, actor, miNombre, canWrite, netoHumedoSum, subtotalesProc, mermaHumProv, mermaHumFinal, onCancel, onSaved }: {
  grupoId: string; grupoNombre: string; totales: RecepcionTotales | null; recepciones: Recepcion[]; defaultNumero: number;
  actor: string; miNombre: string; canWrite: boolean; netoSecoSum: number; netoHumedoSum: number; subtotalesProc: Array<{ proc: string; kg: number }>;
  mermaHumProv: number; mermaHumFinal: number; onCancel: () => void; onSaved: () => void;
}) {
  const [numero, setNumero] = useState(String(totales?.numero ?? defaultNumero));
  const [fecha, setFecha] = useState(() => fechaRecepcionInput(totales?.fecha ?? new Date().toISOString()));
  const [rows, setRows] = useState<{ nombre: string; sno2: string; precio: string }[]>(() =>
    totales
      ? totales.centros.map((c) => ({ nombre: c.nombre ?? '', sno2: numInput(c.sno2), precio: numInput(c.precio) }))
      : recepciones.map((r) => ({ nombre: r.centro_nombre || r.procedencia || '', sno2: numInput(r.peso_kg), precio: numInput(r.tasa) })));
  const [gastos, setGastos] = useState(numInput(totales?.gastos));
  // Al CREAR unos Totales nuevos, pre-llenar Gastos con los gastos de acopio arrastrados
  // al cerrar la caja del centro (Σ gastos de aliados), si el campo está vacío.
  useEffect(() => {
    if (totales) return;
    let vivo = true;
    gastosAcopioDeGrupo(grupoId).then((g) => { if (vivo && g > 0) setGastos((prev) => (prev ? prev : numInput(g))); }).catch(() => { /* red/RLS */ });
    return () => { vivo = false; };
  }, [grupoId, totales]);
  // Pesos Kg (PROMEDIO DE PRECIO DE COMPRA RECEPCIONADA): en unos totales NUEVOS toma el
  // PESO HÚMEDO = total neto HÚMEDO de los pesajes (a pedido: la recepcionada se divide
  // entre el peso húmedo, no el seco).
  const [pesosKg, setPesosKg] = useState(
    totales?.pesos_kg != null ? numInput(totales.pesos_kg)
    : netoHumedoSum > 0 ? numInput(round2(netoHumedoSum)) : '');
  // Humedad Provisional (laboratorio) y Adicional (final) se DERIVAN de las mermas de H2O.
  // Ambas son AGUA a RESTAR del peso húmedo para obtener el SnO2 final (neto seco/limpio):
  //   Provisional (laboratorio) = Merma peso H2O de Humedad Provisional
  //   Adicional (final)         = Merma H2O Final − Merma H2O Provisional (agua extra del secado final)
  const hProvVal = round2(mermaHumProv);
  const hFinalVal = round2(mermaHumFinal - mermaHumProv);
  const [fe, setFe] = useState(numInput(totales?.fe_esteril));
  const [nota, setNota] = useState(totales?.nota ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const centrosParsed: CentroTotal[] = rows.map((r) => ({ nombre: r.nombre.trim() || null, sno2: parseNum(r.sno2), precio: parseNum(r.precio) }));
  const totalSnO2 = sumSnO2(centrosParsed);
  const totalMoneda = totalMonedaTotal(centrosParsed, parseNum(gastos));
  const pesosKgN = parseNum(pesosKg);
  // Promedio de precio de compra recepcionada = Total Moneda ÷ Pesos Kg (neto seco de la fila).
  const tasaRec = tasaRecepcionada(totalMoneda, pesosKgN);
  const hp = hProvVal, hf = hFinalVal, fe2 = parseNum(fe) ?? 0;
  // Las 3 filas (agua provisional + agua adicional final + Fe estéril) se RESTAN al peso húmedo.
  const deducciones = hp + hf + fe2;
  const totalSnO2Final = (pesosKgN ?? 0) - deducciones;
  const totalMonedaFinal = totalMoneda;   // mismo Total Moneda de la recepcionada
  const tasaFinal = totalSnO2Final !== 0 ? totalMonedaFinal / totalSnO2Final : null;

  const addCentro = () => setRows((rs) => [...rs, { nombre: '', sno2: '', precio: '' }]);
  const removeRow = (i: number) => setRows((rs) => rs.filter((_, j) => j !== i));
  const setCell = (i: number, key: 'nombre' | 'sno2' | 'precio', val: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [key]: val } : r)));

  async function guardar() {
    setError(null);
    const numN = Math.floor(Number(numero) || 0);
    if (numN <= 0) { setError('Indicá el número de la recepción.'); return; }
    if ((!totales || numN !== totales.numero) && !window.confirm(`¿Guardar los totales como recepción N.º ${numN}?`)) return;
    setSaving(true);
    try {
      const input = { grupo_id: grupoId, numero: numN, fecha: fechaRecepcionIso(fecha, totales?.fecha), centros: centrosParsed, gastos: parseNum(gastos), pesos_kg: pesosKgN,
        humedad_prov: hProvVal, humedad_final: hFinalVal, fe_esteril: parseNum(fe), nota };
      if (totales) await actualizarTotales(totales.id, input, { actor, actorName: miNombre });
      else await crearTotales(input, actor, miNombre);
      toast('Totales guardados', 'success');
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); setSaving(false); }
  }

  // Celda numérica editable simple (para SnO2 de humedades, gastos, etc.).
  const inputCell = (value: string, onCh: (v: string) => void, opts?: { rojo?: boolean; ph?: string }) => (
    <input className="input mono" style={{ width: '100%', textAlign: 'right', padding: '.2rem .3rem', color: opts?.rojo ? ROJO : undefined }} inputMode="decimal" value={value} onChange={(e) => onCh(e.target.value)} disabled={!canWrite} placeholder={opts?.ph ?? '0,00'} />
  );

  return (
    <Modal title={totales ? `Σ Totales N° ${totales.numero}` : 'Σ Nuevos totales'} size="xl" onClose={onCancel} footer={
      <>
        <button className="btn btn-ghost" onClick={onCancel} disabled={saving}>← Volver</button>
        {canWrite && <button className="btn btn-primary" onClick={() => void guardar()} disabled={saving}>{saving ? 'Guardando…' : 'GUARDAR TOTALES'}</button>}
      </>
    }>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}
      <div className="form-grid" style={{ marginBottom: '.7rem' }}>
        <div className="form-row" style={{ maxWidth: 240 }}>
          <label>N° de Recepción</label>
          <input className="input mono" type="number" min={1} value={numero} onChange={(e) => setNumero(e.target.value)} disabled={!canWrite} placeholder="1" />
        </div>
        <div className="form-row" style={{ maxWidth: 260 }}>
          <label>Fecha y hora de totales</label>
          <input className="input" type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} disabled={!canWrite} />
        </div>
      </div>

      {/* Centros de costo */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', margin: '0 0 1rem' }}>
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '.55rem .7rem', margin: 0 }}>
          <span>Centros de costo</span>
          {canWrite && <button className="btn btn-sm btn-ghost" onClick={addCentro}>+ Añadir centro</button>}
        </div>
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.82rem', margin: 0 }}>
            <thead><tr><th style={{ textAlign: 'right', width: 130 }}>Total SnO2</th><th style={{ textAlign: 'right', width: 130 }}>Precio / Tasa</th><th style={{ textAlign: 'right', width: 150 }}>Total Moneda</th><th>Centro de costo</th>{canWrite && <th></th>}</tr></thead>
            <tbody>
              {!rows.length ? (
                <tr><td colSpan={canWrite ? 5 : 4} className="muted" style={{ textAlign: 'center' }}>Sin centros. Usá «+ Añadir centro».</td></tr>
              ) : rows.map((r, i) => (
                <tr key={i}>
                  <td style={{ padding: 2 }}>{inputCell(r.sno2, (v) => setCell(i, 'sno2', v))}</td>
                  <td style={{ padding: 2 }}>{inputCell(r.precio, (v) => setCell(i, 'precio', v), { ph: '$ 0,00' })}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{n2(totalMonedaCentro(centrosParsed[i]))}</td>
                  <td style={{ padding: 2 }}><input className="input" style={{ padding: '.2rem .35rem', textTransform: 'uppercase' }} value={r.nombre} onChange={(e) => setCell(i, 'nombre', e.target.value)} disabled={!canWrite} placeholder="LOS PIJIGUAOS" /></td>
                  {canWrite && <td style={{ textAlign: 'right' }}><button className="btn btn-sm btn-ghost" onClick={() => removeRow(i)} title="Quitar">✕</button></td>}
                </tr>
              ))}
              {canWrite && (
                <tr>
                  <td colSpan={2} style={{ textAlign: 'right', fontWeight: 600 }}>GASTOS →</td>
                  <td style={{ padding: 2 }}>{inputCell(gastos, setGastos)}</td>
                  <td className="muted" style={{ fontSize: '.78rem' }}>se suma al Total Moneda</td>
                  <td></td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(totalSnO2)}</td>
                <td></td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(totalMoneda)}</td>
                <td style={{ fontWeight: 800 }}>TOTALES</td>
                {canWrite && <td></td>}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Neto seco por procedencia (Σ pesajes) */}
      {subtotalesProc.length > 0 && (
        <div className="card" style={{ padding: '.5rem .7rem', margin: '0 0 1rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem .8rem', alignItems: 'center' }}>
            <span className="muted" style={{ fontSize: '.76rem', fontWeight: 600 }}>Neto seco por procedencia:</span>
            {subtotalesProc.map((s) => (
              <span key={s.proc} className="mono" style={{ fontSize: '.78rem', border: '1px solid var(--border,#3a3a3a)', borderRadius: 6, padding: '.15rem .5rem' }}>
                <span className="muted" style={{ fontWeight: 600 }}>{s.proc}</span> · <strong>{n2(s.kg)} Kg</strong>
              </span>
            ))}
            <span className="mono" style={{ fontSize: '.78rem', marginLeft: 'auto' }}>Σ <strong>{n2(subtotalesProc.reduce((a, s) => a + s.kg, 0))} Kg</strong></span>
          </div>
        </div>
      )}

      {/* Resumen (recepcionada + costo final) */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', margin: 0 }}>
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.85rem', margin: 0 }}>
            <thead><tr><th style={{ textAlign: 'right', width: 150 }}>Total SnO2</th><th style={{ textAlign: 'right', width: 130 }}>Precio / Tasa</th><th style={{ textAlign: 'right', width: 160 }}>Total Moneda</th><th>Concepto</th></tr></thead>
            <tbody>
              <tr style={{ background: 'rgba(255,138,0,.08)' }}>
                <td style={{ padding: 2 }}>{inputCell(pesosKg, setPesosKg, { ph: 'Pesos Kg' })}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>$ {n2(tasaRec)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(totalMoneda)}</td>
                <td style={{ fontWeight: 800 }}>PROMEDIO DE PRECIO DE COMPRA RECEPCIONADA</td>
              </tr>
              <tr>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: ROJO }} title="= Merma peso H2O de Humedad Provisional">{n2(hProvVal)}</td>
                <td></td><td></td>
                <td>HUMEDAD PROVISIONAL (LABORATORIO)</td>
              </tr>
              <tr>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: ROJO }} title="= Merma H2O Final − Merma H2O Provisional (agua extra, se resta)">{n2(hFinalVal)}</td>
                <td></td><td></td>
                <td>HUMEDAD ADICIONAL (FINAL)</td>
              </tr>
              <tr>
                <td style={{ padding: 2 }}>{inputCell(fe, setFe, { rojo: true })}</td>
                <td></td><td></td>
                <td>Fe esteril</td>
              </tr>
              <tr style={{ borderTop: '2px solid var(--border-strong, #888)' }}>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(totalSnO2Final)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>$ {n2(tasaFinal)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(totalMonedaFinal)}</td>
                <td style={{ fontWeight: 800 }}>PROMEDIO DE PRECIO DE COSTO FINAL</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Recepciones COMPARTIDAS ("EL BURRO"): desglose 50/50 (MGG ↔ socio) del costo final. */}
      {esRecepcionCompartida(grupoNombre) && (
        <DesgloseKgTotal kg={totalSnO2Final} tasa={tasaFinal} valor={totalMonedaFinal} />
      )}

      <small className="hint muted" style={{ display: 'block', marginTop: '.6rem' }}>
        Total Moneda = Total SnO2 × Precio/Tasa (+ Gastos). Tasa recepcionada (promedio de precio de compra) = Total Moneda ÷ Pesos Kg (neto húmedo).
        Costo final: SnO2 = Pesos Kg (peso húmedo) − Humedad Prov. − Humedad Adicional − Fe estéril (las 3 se restan); Total Moneda = el mismo de la recepcionada; Tasa final = Total Moneda ÷ SnO2 final
        (si es 0, se toma el Total Moneda recepcionado); Tasa = Total Moneda ÷ SnO2.
        <br /><strong>Humedad Provisional (laboratorio)</strong> = Merma peso H2O de Humedad Provisional; <strong>Humedad Adicional (final)</strong> = Merma H2O Provisional − Merma H2O Final (ambas se calculan solas desde las tablas de humedad).
      </small>

      <div className="form-row" style={{ marginTop: '.6rem' }}>
        <label>Nota <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
        <textarea className="input" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} disabled={!canWrite} placeholder="Observaciones…" />
      </div>
    </Modal>
  );
}

/* ───────────── CERRAR RECEPCIÓN · snapshot + histórico ───────────── */
function CerrarRecepcionModal({ numeroActual, grupo, actor, miNombre, datos, confirmar, onCerrado, onClose }: {
  numeroActual: number | null;
  grupo: RecepcionGrupo; actor: string; miNombre: string;
  datos: Record<string, unknown>;
  confirmar: (c: { message: string; onConfirm: () => void; confirmText?: string; danger?: boolean; success?: boolean } | null) => void;
  onCerrado: () => Promise<void>; onClose: () => void;
}) {
  const [cierres, setCierres] = useState<RecepcionCierre[]>([]);
  const [numero, setNumero] = useState('');
  const [almacenNeto, setAlmacenNeto] = useState('');
  const [ver, setVer] = useState<RecepcionCierre | null>(null);
  const [aReabrir, setAReabrir] = useState<RecepcionCierre | null>(null);
  const [saving, setSaving] = useState(false);

  // TOTAL NETO seco (Σ pesajes) y TASA FINAL (de los últimos Totales) → entran al inventario al cerrar.
  const pesajes = (datos.pesajes ?? []) as RecepcionPesaje[];
  const totales = (datos.totales ?? []) as RecepcionTotales[];
  const netoSeco = useMemo(() => pesajes.reduce((a, p) => a + Number(p.total_neto_seco ?? 0), 0), [pesajes]);
  const tasaFinal = useMemo(() => {
    const conTasa = totales.filter((t) => t.tasa_final != null);
    const ult = numeroActual == null ? conTasa[0] : conTasa.find((t) => t.numero === numeroActual);
    return ult?.tasa_final ?? null;
  }, [totales, numeroActual]);
  const valorNeto = netoSeco * Number(tasaFinal ?? 0);

  const cargar = useCallback(async () => {
    const [cs, nn] = await Promise.all([listCierres(grupo.id), nextNumeroCierre()]);
    setCierres(cs); setNumero((n) => n || String(nn));
  }, [grupo.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  // Default: la casiterita recepcionada entra al almacén de CASITERITA de LOS PINOS
  // (la "parte casiterita" de esa sede). Se resuelve dinámico para no hardcodear el
  // nombre exacto; el usuario igual puede cambiarlo en el selector.
  useEffect(() => {
    let cancel = false;
    listAlmacenes().then((als) => {
      if (cancel) return;
      const cas = als.find((a) => /casiterita/i.test(a.nombre) && /pino/i.test((a.sede ?? '')));
      if (cas) setAlmacenNeto((v) => v || cas.nombre);
    }).catch(() => { /* RLS/red: el usuario lo elige a mano */ });
    return () => { cancel = true; };
  }, []);

  function cerrar() {
    const n = numeroActual ?? Math.floor(Number(numero) || 0);
    if (n <= 0) { toast('Indicá el número de la recepción', 'error'); return; }
    // Si hay neto seco con tasa final, exigimos almacén/subalmacén para la entrada al inventario.
    if (netoSeco > 0 && Number(tasaFinal ?? 0) > 0 && !almacenNeto) {
      toast('Elegí el almacén / subalmacén donde entra el TOTAL NETO seco', 'error'); return;
    }
    // Cerrar VACÍA la tarjeta (queda copia en el histórico): confirmamos porque es irreversible.
    confirmar({
      message: `Al cerrar la Recepción N° ${n} se guarda una copia de TODO en el histórico y la tarjeta «${grupo.nombre}» queda EN BLANCO (se borran recepciones, laboratorio, humedad, pesajes, conciliación y totales de esta tarjeta). ¿Continuar?`,
      confirmText: 'Continuar', success: true,
      onConfirm: async () => {
        confirmar(null);
        setSaving(true);
        try {
          const vigente = await leerNumeroRecepcionActivo();
          if (vigente != null && vigente !== n) {
            await onCerrado();
            toast(`El número vigente cambió a ${vigente}. Confirma el cierre con el número actualizado.`, 'warning');
            setSaving(false);
            return;
          }
          await crearCierre({ grupoId: grupo.id, grupoNombre: grupo.nombre, numero: n, datos, tasaFinal, almacenNeto: almacenNeto || null }, actor, miNombre);
          toast(`Recepción N° ${n} cerrada${netoSeco > 0 && Number(tasaFinal ?? 0) > 0 && almacenNeto ? ` · ${n2(netoSeco)} Kg al inventario` : ''}`, 'success');
          await onCerrado();   // refresca la tarjeta (ahora vacía)
          onClose();           // cierra el modal: los datos ya se vaciaron, evita doble cierre
        }
        catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cerrar', 'error'); setSaving(false); }
      },
    });
  }
  function borrar(c: RecepcionCierre) {
    confirmar({ message: `¿Borrar el cierre N° ${c.numero}?${c.neto_seco_mov_id ? ' Se revertirá el neto seco que entró al inventario.' : ''}`, onConfirm: async () => {
      confirmar(null);
      try { await eliminarCierre(c.id, actor, miNombre); await cargar(); } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo borrar', 'error'); }
    } });
  }

  if (ver) {
    return (
      <CierreDetalleModal
        cierre={ver}
        canWrite
        onReabrir={() => { const c = ver; setVer(null); setAReabrir(c); }}
        onClose={() => setVer(null)}
      />
    );
  }

  return (
    <Modal title={`🔒 Cerrar recepción · ${grupo.nombre}`} size="lg" onClose={onClose} footer={<button className="btn btn-ghost" onClick={onClose}>Cerrar</button>}>
      <div className="card" style={{ marginBottom: '.9rem' }}>
        <div className="card-title"><span>Cerrar la recepción actual</span></div>
        <p className="hint muted" style={{ fontSize: '.84rem', marginTop: 0 }}>Guarda un snapshot con <strong>TODOS los datos</strong> de esta tarjeta (recepciones, laboratorio, humedad prov/final, pesajes, conciliación y totales) en el histórico y <strong>deja la tarjeta EN BLANCO</strong> para la próxima recepción. La configuración de columnas del laboratorio (minerales) se conserva.</p>
        <div className="form-grid">
          <div className="form-row" style={{ maxWidth: 200 }}>
            <label>N° de Recepción</label>
            <input className="input mono" type="number" min={1} value={numeroActual ?? numero} readOnly={numeroActual != null} onChange={(e) => setNumero(e.target.value)} placeholder="1" />
          </div>
        </div>

        {/* TOTAL NETO seco → entra al inventario al cerrar, valuado a la tasa final de Totales */}
        <div className="card" style={{ margin: '.5rem 0 .8rem', borderColor: 'rgba(255,138,0,.4)' }}>
          <div className="card-title" style={{ margin: '0 0 .5rem' }}>🪙 Entrada al inventario · TOTAL NETO seco</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.6rem 1.4rem', alignItems: 'flex-end' }}>
            <div>
              <div className="muted" style={{ fontSize: '.72rem' }}>TOTAL NETO seco (Σ pesajes)</div>
              <div className="mono" style={{ fontWeight: 800, fontSize: '1.05rem' }}>{n2(netoSeco)} Kg</div>
            </div>
            <div>
              <div className="muted" style={{ fontSize: '.72rem' }}>Tasa final (de Totales)</div>
              <div className="mono" style={{ fontWeight: 800, fontSize: '1.05rem' }}>{tasaFinal != null ? `$ ${n2(tasaFinal)}` : '— sin Totales —'}</div>
            </div>
            <div>
              <div className="muted" style={{ fontSize: '.72rem' }}>Valor (neto seco × tasa)</div>
              <div className="mono" style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--primary, #ff8a00)' }}>{n2(valorNeto)} USD</div>
            </div>
          </div>
          {netoSeco > 0 && Number(tasaFinal ?? 0) > 0 ? (
            <div style={{ marginTop: '.6rem' }}>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '.82rem', marginBottom: '.3rem' }}>Almacén / subalmacén destino <span style={{ color: 'var(--danger)' }}>*</span></label>
              <AlmacenPicker value={almacenNeto} onChange={setAlmacenNeto} label="Subalmacén" sedeLabel="Almacén" />
              <small className="hint muted" style={{ fontSize: '.74rem' }}>El neto seco entra como CASITERITA a la tasa final, en el almacén → subalmacén elegido.</small>
            </div>
          ) : (
            <div className="muted" style={{ fontSize: '.74rem', marginTop: '.4rem' }}>
              {netoSeco <= 0 ? 'No hay neto seco para ingresar.' : 'Cargá los Totales (con su Tasa final) para que el neto seco entre al inventario al cerrar.'}
            </div>
          )}
        </div>

        <button className="btn btn-warning" onClick={() => void cerrar()} disabled={saving}>{saving ? 'Cerrando…' : '🔒 Cerrar recepción'}</button>
      </div>

      <h4 style={{ margin: '.4rem 0' }}>Histórico de cierres</h4>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th style={{ width: 100 }}>N°</th><th>Fecha</th><th></th></tr></thead>
          <tbody>
            {!cierres.length ? (
              <tr><td colSpan={3}><EmptyState message="Sin cierres todavía." icon="🔒" /></td></tr>
            ) : cierres.map((c) => (
              <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => setVer(c)} title="Ver el detalle">
                <td className="mono"><strong>N° {c.numero}</strong></td>
                <td className="muted">{dateTime(c.fecha)}</td>
                <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                  <button className="btn btn-sm btn-ghost" onClick={() => setVer(c)} title="Ver detalle">👁 Ver</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setAReabrir(c)} title="Volver a abrir esta recepción (con motivo)">🔓 Reabrir</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => borrar(c)} title="Borrar">🗑</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {aReabrir && (
        <ReabrirCierreModal
          cierre={aReabrir}
          actor={actor}
          miNombre={miNombre}
          onReabierta={async () => { setAReabrir(null); await cargar(); await onCerrado(); onClose(); }}
          onClose={() => setAReabrir(null)}
        />
      )}
    </Modal>
  );
}

/** Modal de motivo obligatorio para volver a abrir una recepción cerrada. */
export function ReabrirCierreModal({ cierre, actor, miNombre, onReabierta, onClose }: {
  cierre: RecepcionCierre;
  actor: string;
  miNombre: string;
  onReabierta: () => Promise<void>;
  onClose: () => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);

  async function confirmarReapertura() {
    const mot = motivo.trim();
    if (mot.length < 3) {
      toast('Indicá el motivo por el cual se vuelve a abrir la recepción.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await reabrirCierre(cierre, { motivo: mot, actor, actorName: miNombre });
      toast(`Recepción N° ${cierre.numero} (${cierre.grupo_nombre || 'Recepción'}) reabierta · Motivo: ${mot}`, 'success');
      await onReabierta();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo reabrir la recepción.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={`🔓 Reabrir Recepción N° ${cierre.numero}`}
      size="md"
      onClose={() => { if (!saving) onClose(); }}
      footer={
        <>
          <button className="btn btn-ghost" disabled={saving} onClick={onClose}>Cancelar</button>
          <button
            className="btn btn-warning"
            disabled={saving || motivo.trim().length < 3}
            onClick={() => void confirmarReapertura()}
          >
            {saving ? 'Reabriendo…' : `🔓 Reabrir N° ${cierre.numero}`}
          </button>
        </>
      }
    >
      <p style={{ fontSize: '.86rem', marginTop: 0 }}>
        Se restaurarán todos los datos de la <strong>Recepción N° {cierre.numero}</strong> en la tarjeta{' '}
        <strong>{cierre.grupo_nombre || 'Recepción'}</strong> (recepciones, análisis, humedades, pesajes, conciliación y totales)
        {cierre.neto_seco_mov_id ? ' y se revertirá el neto seco que ingresó al inventario.' : '.'}
      </p>
      <div className="form-row">
        <label>Motivo de reapertura <span style={{ color: 'var(--danger)' }}>*</span></label>
        <textarea
          className="input"
          rows={3}
          autoFocus
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Ej. Faltó cargar un pesaje / corrección de análisis / se cerró por error…"
        />
        <small className="hint muted">El motivo queda registrado en la auditoría y en el movimiento de reversión del inventario.</small>
      </div>
    </Modal>
  );
}

/** Histórico propio de cierres de una tarjeta de recepción (con vista detalle y reapertura con motivo). */
function HistoricoCierresGrupoModal({ grupo, cierres, canWrite, actor, miNombre, confirmar, onReload, onClose }: {
  grupo: RecepcionGrupo;
  cierres: RecepcionCierre[];
  canWrite: boolean;
  actor: string;
  miNombre: string;
  confirmar: (c: { message: string; onConfirm: () => void; confirmText?: string; danger?: boolean; success?: boolean } | null) => void;
  onReload: () => Promise<void>;
  onClose: () => void;
}) {
  const [ver, setVer] = useState<RecepcionCierre | null>(null);
  const [aReabrir, setAReabrir] = useState<RecepcionCierre | null>(null);

  function borrar(c: RecepcionCierre) {
    confirmar({
      message: `¿Borrar el cierre N° ${c.numero}?${c.neto_seco_mov_id ? ' Se revertirá el neto seco que entró al inventario.' : ''}`,
      onConfirm: async () => {
        confirmar(null);
        try { await eliminarCierre(c.id, actor, miNombre); await onReload(); toast(`Cierre N° ${c.numero} borrado`, 'success'); }
        catch (e) { toast(e instanceof Error ? e.message : 'No se pudo borrar', 'error'); }
      },
    });
  }

  if (ver) {
    return (
      <CierreDetalleModal
        cierre={ver}
        canWrite={canWrite}
        onReabrir={canWrite ? () => { const c = ver; setVer(null); setAReabrir(c); } : undefined}
        onClose={() => setVer(null)}
      />
    );
  }

  return (
    <Modal title={`📚 Histórico de recepciones cerradas · ${grupo.nombre}`} size="xl" onClose={onClose} footer={<button className="btn btn-primary" onClick={onClose}>Cerrar</button>}>
      <p className="hint muted" style={{ marginTop: 0, fontSize: '.84rem' }}>
        Aquí se guarda el histórico completo de todas las recepciones cerradas de <strong>{grupo.nombre}</strong>. Puedes consultar cada cierre o volver a abrirlo indicando el motivo.
      </p>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead>
            <tr>
              <th style={{ width: 95 }}>N°</th>
              <th>Fecha de cierre</th>
              <th style={{ textAlign: 'right' }}>Recepciones</th>
              <th style={{ textAlign: 'right' }}>Total (Kg)</th>
              <th style={{ textAlign: 'right' }}>Neto seco</th>
              <th style={{ textAlign: 'right' }}>Tasa final</th>
              <th>Cerró</th>
              <th style={{ textAlign: 'right' }}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {!cierres.length ? (
              <tr><td colSpan={8}><EmptyState message="Sin recepciones cerradas en este centro todavía." icon="📚" /></td></tr>
            ) : cierres.map((c) => {
              const r = resumenDeCierre(c).centro;
              return (
                <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => setVer(c)} title="Ver el detalle completo">
                  <td className="mono"><strong>N° {c.numero}</strong></td>
                  <td className="muted">{dateTime(c.fecha)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{r.nRecepciones}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(r.totalKg)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{n2(r.netoSeco)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{c.tasa_final != null ? `$ ${n2(c.tasa_final)}` : '—'}</td>
                  <td className="muted" style={{ fontSize: '.78rem' }}>{c.actor_name || c.actor || '—'}</td>
                  <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    <button className="btn btn-sm btn-ghost" onClick={() => setVer(c)} title="Ver detalle">👁 Ver</button>
                    {canWrite && (
                      <>
                        <button className="btn btn-sm btn-warning" onClick={() => setAReabrir(c)} title="Volver a abrir esta recepción indicando un motivo">🔓 Reabrir</button>
                        <button className="btn btn-sm btn-ghost" onClick={() => borrar(c)} title="Borrar">🗑</button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {aReabrir && (
        <ReabrirCierreModal
          cierre={aReabrir}
          actor={actor}
          miNombre={miNombre}
          onReabierta={async () => { setAReabrir(null); await onReload(); onClose(); }}
          onClose={() => setAReabrir(null)}
        />
      )}
    </Modal>
  );
}

export function CierreDetalleModal({ cierre, canWrite = false, onReabrir, onClose }: {
  cierre: RecepcionCierre;
  canWrite?: boolean;
  onReabrir?: () => void;
  onClose: () => void;
}) {
  const d = cierre.datos as {
    recepciones?: Recepcion[]; minerales?: RecepcionMineral[]; analisis?: RecepcionAnalisis[];
    humProv?: HumedadProv[]; humFinal?: HumedadFinal[]; pesajes?: RecepcionPesaje[];
    conciliaciones?: RecepcionConciliacion[]; totales?: RecepcionTotales[];
  };
  const minerales = d.minerales ?? [];
  const analisis = d.analisis ?? [];
  const recepciones = d.recepciones ?? [];
  const noop = () => {};
  const noopReload = async () => {};

  return (
    <Modal
      title={`🔒 RECEPCIÓN CERRADA · N° ${cierre.numero}`}
      size="xl"
      onClose={onClose}
      footer={
        <>
          {canWrite && onReabrir && (
            <button className="btn btn-warning" onClick={onReabrir}>🔓 Reabrir recepción</button>
          )}
          <button className="btn btn-primary" onClick={onClose}>Cerrar</button>
        </>
      }
    >
      <div className="muted" style={{ marginBottom: '.8rem' }}>{cierre.grupo_nombre} · {dateTime(cierre.fecha)}</div>

      {cierre.neto_seco_mov_id && (
        <div className="card" style={{ marginBottom: '.8rem', borderColor: 'rgba(255,138,0,.4)' }}>
          <div className="card-title" style={{ margin: '0 0 .4rem' }}>🪙 Entrada al inventario · TOTAL NETO seco</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem 1.4rem', fontSize: '.86rem' }}>
            <span>Neto seco: <strong className="mono">{n2(cierre.neto_seco ?? 0)} Kg</strong></span>
            <span>Tasa final: <strong className="mono">$ {n2(cierre.tasa_final)}</strong></span>
            <span>Valor: <strong className="mono">{n2(Number(cierre.neto_seco ?? 0) * Number(cierre.tasa_final ?? 0))} USD</strong></span>
            <span>Almacén: <strong>{cierre.almacen_neto || '—'}</strong></span>
          </div>
        </div>
      )}

      <h4 style={{ margin: '.4rem 0' }}>📦 Recepciones</h4>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.82rem' }}>
          <thead><tr><th>Item</th><th>Fecha</th><th style={{ textAlign: 'right' }}>Peso (Kg)</th><th>Procedencia</th><th>Centro de Acopio</th></tr></thead>
          <tbody>
            {!recepciones.length ? <tr><td colSpan={5} className="muted" style={{ textAlign: 'center' }}>Sin recepciones.</td></tr>
            : recepciones.map((r) => (
              <tr key={r.id}><td className="mono">{r.item}</td><td className="muted" style={{ fontSize: '.8rem' }}>{dateTime(r.fecha)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(r.peso_kg)}</td><td><strong>{r.procedencia}</strong></td>
                <td>{r.centro_nombre ? `Centro de Acopio ${r.centro_nombre}` : '—'}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <h4 style={{ margin: '1rem 0 .4rem', textAlign: 'center', color: 'var(--primary, #ff8a00)' }}>RECEPCIÓN GLOBAL LABORATORIO</h4>
      <LabGrid grupoId={cierre.grupo_id ?? ''} minerales={minerales} analisis={analisis} canWrite={false} actor="" miNombre="" onReload={noopReload} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1rem', marginTop: '1rem' }}>
        <HumedadProvCard filas={d.humProv ?? []} netoHumedoSum={(d.pesajes ?? []).reduce((a, p) => a + Number(p.total_neto_humedo ?? 0), 0)} canWrite={false} onAgregar={noop} onBorrar={noop} onReload={noopReload} />
        <HumedadFinalCard filas={d.humFinal ?? []} netoSeco={(d.pesajes ?? []).reduce((a, p) => a + Number(p.total_neto_seco ?? 0), 0)} canWrite={false} onAgregar={noop} onBorrar={noop} onReload={noopReload} />
      </div>

      <h4 style={{ margin: '1rem 0 .4rem' }}>⚖ Pesos (Bigbags)</h4>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.82rem' }}>
          <thead><tr><th>#</th><th>Fecha</th><th style={{ textAlign: 'right' }}>Bigbags</th><th style={{ textAlign: 'right' }}>Total húmedo</th><th style={{ textAlign: 'right' }}>Total seco</th></tr></thead>
          <tbody>
            {!(d.pesajes ?? []).length ? <tr><td colSpan={5} className="muted" style={{ textAlign: 'center' }}>Sin pesos.</td></tr>
            : (d.pesajes ?? []).map((p) => (
              <tr key={p.id}><td className="mono">{p.item}</td><td className="muted" style={{ fontSize: '.8rem' }}>{dateTime(p.fecha)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{p.bigbags.length}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(p.total_neto_humedo ?? 0)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(p.total_neto_seco ?? 0)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <h4 style={{ margin: '1rem 0 .4rem' }}>⚖ Conciliación</h4>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.82rem' }}>
          <thead><tr><th>N°</th><th style={{ textAlign: 'right' }}>Reportado (Kg)</th><th style={{ textAlign: 'right' }}>Kg No Llegó</th><th style={{ textAlign: 'right' }}>% no llegó</th></tr></thead>
          <tbody>
            {!(d.conciliaciones ?? []).length ? <tr><td colSpan={4} className="muted" style={{ textAlign: 'center' }}>Sin conciliaciones.</td></tr>
            : (d.conciliaciones ?? []).map((c) => (
              <tr key={c.id}><td className="mono"><strong>N° {c.numero}</strong></td>
                <td className="mono" style={{ textAlign: 'right' }}>{n2(c.total_reportado ?? 0)}</td>
                <td className="mono" style={{ textAlign: 'right', color: ROJO }}>{n2(c.kg_no_llego ?? 0)}</td>
                <td className="mono" style={{ textAlign: 'right', color: ROJO }}>{c.pct_no_llego != null ? `${n2(c.pct_no_llego)}%` : '—'}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <h4 style={{ margin: '1rem 0 .4rem' }}>Σ Totales</h4>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.82rem' }}>
          <thead><tr><th>N°</th><th style={{ textAlign: 'right' }}>Total SnO2</th><th style={{ textAlign: 'right' }}>Tasa recep.</th><th style={{ textAlign: 'right' }}>Total Moneda</th></tr></thead>
          <tbody>
            {!(d.totales ?? []).length ? <tr><td colSpan={4} className="muted" style={{ textAlign: 'center' }}>Sin totales.</td></tr>
            : (d.totales ?? []).map((t) => (
              <tr key={t.id}><td className="mono"><strong>N° {t.numero}</strong></td>
                <td className="mono" style={{ textAlign: 'right' }}>{n2(t.total_sno2 ?? 0)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>$ {n2(t.tasa_recepcionada)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{n2(t.total_moneda ?? 0)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

/* ───────────── Alta / edición de una recepción ───────────── */
function RecepcionFormModal({ grupoId, recepcion, actor, miNombre, onClose, onSaved }: {
  grupoId: string; recepcion?: Recepcion; actor: string; miNombre: string; onClose: () => void; onSaved: () => void;
}) {
  const esEdicion = !!recepcion;
  const [item, setItem] = useState(recepcion ? String(recepcion.item) : '');
  const [fecha, setFecha] = useState(recepcion ? recepcion.fecha.slice(0, 16) : new Date().toISOString().slice(0, 16));
  const [peso, setPeso] = useState(recepcion ? numInput(recepcion.peso_kg) : '');
  const [procedencia, setProcedencia] = useState(recepcion?.procedencia ?? '');
  const [centro, setCentro] = useState(recepcion?.centro_nombre ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null);
    const pesoNum = parseNum(peso) ?? 0;
    if (!procedencia.trim()) { setError('Indicá la procedencia.'); return; }
    setSaving(true);
    try {
      const fechaIso = fecha ? new Date(fecha).toISOString() : new Date().toISOString();
      if (esEdicion && recepcion) {
        await actualizarRecepcion(recepcion.id, { item: item ? Number(item) : undefined, fecha: fechaIso, peso_kg: pesoNum, procedencia, centro_nombre: centro }, { actor, actorName: miNombre });
      } else {
        await crearRecepcion({ grupo_id: grupoId, item: item ? Number(item) : null, fecha: fechaIso, peso_kg: pesoNum, procedencia, centro_nombre: centro, origen: 'manual' }, actor, miNombre);
      }
      toast(esEdicion ? 'Recepción actualizada' : 'Recepción creada', 'success');
      onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar'); setSaving(false); }
  }

  return (
    <Modal title={esEdicion ? `✎ Recepción #${recepcion?.item}` : '+ Nueva recepción'} size="md" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" form="rec-form" className="btn btn-primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
      </>
    }>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}
      <form id="rec-form" onSubmit={submit}>
        <div className="form-grid">
          <div className="form-row"><label>Item <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label><input className="input mono" type="number" min={1} value={item} onChange={(e) => setItem(e.target.value)} placeholder="auto" /></div>
          <div className="form-row"><label>Fecha y hora</label><input className="input" type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
        </div>
        <div className="form-grid">
          <div className="form-row"><label>Peso (Kg)</label><input className="input mono" inputMode="decimal" value={peso} onChange={(e) => setPeso(e.target.value)} placeholder="0,00" /></div>
          <div className="form-row"><label>Procedencia</label><input className="input" value={procedencia} onChange={(e) => setProcedencia(e.target.value)} placeholder="LA ESPERANZA" style={{ textTransform: 'uppercase' }} /></div>
        </div>
        <div className="form-row"><label>Centro de Acopio <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label><input className="input" value={centro} onChange={(e) => setCentro(e.target.value)} placeholder="LA ESPERANZA" /></div>
        <small className="hint muted">La procedencia se guarda en MAYÚSCULAS. Para las recepciones creadas desde el cierre de caja, la procedencia (centro o aliado) y el Centro de Acopio se completan solos.</small>
      </form>
    </Modal>
  );
}

/* ───────────── Configurar procedencias (catálogo editable / borrable) ───────────── */
function ConfigProcedenciasModal({ onClose, onChanged }: { onClose: () => void; onChanged: () => Promise<void> }) {
  const [items, setItems] = useState<RecepcionProcedencia[]>([]);
  const [nombre, setNombre] = useState('');
  const [color, setColor] = useState('#7fa7b0');
  const [busy, setBusy] = useState(false);
  const [editando, setEditando] = useState<RecepcionProcedencia | null>(null);
  const [edNombre, setEdNombre] = useState('');
  const [edColor, setEdColor] = useState('#7fa7b0');
  const [borrar, setBorrar] = useState<RecepcionProcedencia | null>(null);

  const cargar = useCallback(async () => { setItems(await listProcedencias(false)); }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  async function agregar() {
    if (!nombre.trim()) { toast('Indicá el nombre de la procedencia', 'error'); return; }
    setBusy(true);
    try { await crearProcedencia({ nombre, color }); setNombre(''); await cargar(); await onChanged(); toast('Procedencia agregada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo agregar', 'error'); }
    finally { setBusy(false); }
  }
  function abrirEditar(p: RecepcionProcedencia) { setEditando(p); setEdNombre(p.nombre); setEdColor(p.color ?? '#7fa7b0'); }
  async function guardarEditar() {
    if (!editando) return;
    const n = edNombre.trim();
    if (!n) { toast('Indicá el nombre', 'error'); return; }
    try { await actualizarProcedencia(editando.id, { nombre: n, color: edColor }); setEditando(null); await cargar(); await onChanged(); toast('Procedencia actualizada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error'); }
  }
  async function confirmarBorrar() {
    if (!borrar) return;
    try { await eliminarProcedencia(borrar.id); setBorrar(null); await cargar(); await onChanged(); toast('Procedencia borrada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo borrar', 'error'); }
  }
  async function toggle(p: RecepcionProcedencia) {
    try { await actualizarProcedencia(p.id, { activo: !p.activo }); await cargar(); await onChanged(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cambiar', 'error'); }
  }

  return (
    <Modal title="⚙ Configurar procedencias" size="lg" onClose={onClose} footer={<button className="btn btn-primary" onClick={onClose}>Cerrar</button>}>
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div className="card-title"><span>Nueva procedencia</span></div>
        <div className="form-grid">
          <div className="form-row"><label>Nombre</label><input className="input" style={{ textTransform: 'uppercase' }} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="COMERCIALIZACION EDINSON" /></div>
          <div className="form-row"><label>Color</label><input className="input" type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ height: 38, padding: 2 }} /></div>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => void agregar()} disabled={busy}>+ Agregar procedencia</button>
      </div>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th style={{ width: 60 }}>Orden</th><th>Procedencia</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {!items.length && <tr><td colSpan={4} className="muted" style={{ textAlign: 'center' }}>Sin procedencias. Agregá una arriba.</td></tr>}
            {items.map((p) => (
              <tr key={p.id} style={{ opacity: p.activo ? 1 : .5 }}>
                <td className="mono">{p.orden}</td>
                <td><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: p.color ?? '#ccc', marginRight: 6 }} /><strong>{p.nombre}</strong></td>
                <td>{p.activo ? '🟢 Activo' : '⚪ Oculto'}</td>
                <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <button className="btn btn-sm btn-ghost" onClick={() => abrirEditar(p)} title="Editar">✎</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => void toggle(p)}>{p.activo ? 'Ocultar' : 'Mostrar'}</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setBorrar(p)} title="Borrar">🗑</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small className="hint muted">El desplegable de la tabla de pesos usa estas procedencias. Borrar una NO afecta los pesos ya guardados.</small>

      {editando && (
        <Modal title="✎ Editar procedencia" size="sm" onClose={() => setEditando(null)} footer={
          <><button className="btn btn-ghost" onClick={() => setEditando(null)}>Cancelar</button><button className="btn btn-primary" onClick={() => void guardarEditar()}>Guardar</button></>
        }>
          <div className="form-row"><label>Nombre</label><input className="input" style={{ textTransform: 'uppercase' }} value={edNombre} onChange={(e) => setEdNombre(e.target.value)} /></div>
          <div className="form-row" style={{ marginTop: '.5rem' }}><label>Color</label><input className="input" type="color" value={edColor} onChange={(e) => setEdColor(e.target.value)} style={{ height: 38, padding: 2 }} /></div>
        </Modal>
      )}
      {borrar && (
        <ConfirmDialog title="Borrar procedencia" message={`¿Borrar la procedencia "${borrar.nombre}"? No afecta los pesos ya guardados.`} confirmText="Borrar" danger
          onConfirm={() => void confirmarBorrar()} onCancel={() => setBorrar(null)} />
      )}
    </Modal>
  );
}

/* ───────────── Configurar minerales (columnas del laboratorio) ───────────── */
function ConfigMineralesModal({ onClose, onChanged }: { onClose: () => void; onChanged: () => Promise<void> }) {
  const [minerales, setMinerales] = useState<RecepcionMineral[]>([]);
  const [nombre, setNombre] = useState('');
  const [subtitulo, setSubtitulo] = useState('');
  const [modo, setModo] = useState<'abc' | 'prom'>('abc');
  const [color, setColor] = useState('#cccccc');
  const [busy, setBusy] = useState(false);
  const [renombrando, setRenombrando] = useState<RecepcionMineral | null>(null);
  const [nuevoNombre, setNuevoNombre] = useState('');

  const cargar = useCallback(async () => { setMinerales(await listMinerales(false)); }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  async function agregar() {
    if (!nombre.trim()) { toast('Indicá el nombre del mineral', 'error'); return; }
    setBusy(true);
    try { await crearMineral({ nombre, subtitulo: subtitulo || null, modo, color }); setNombre(''); setSubtitulo(''); await cargar(); await onChanged(); toast('Mineral agregado', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo agregar', 'error'); }
    finally { setBusy(false); }
  }
  async function toggle(m: RecepcionMineral) {
    try { await setMineralActivo(m.id, !m.activo); await cargar(); await onChanged(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cambiar', 'error'); }
  }
  function abrirRenombrar(m: RecepcionMineral) { setRenombrando(m); setNuevoNombre(m.nombre); }
  async function confirmarRenombrar() {
    if (!renombrando) return;
    const n = nuevoNombre.trim();
    if (!n) { toast('Indicá el nombre', 'error'); return; }
    try { await actualizarMineral(renombrando.id, { nombre: n }); setRenombrando(null); await cargar(); await onChanged(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo renombrar', 'error'); }
  }

  return (
    <Modal title="⚙ Configurar minerales" size="lg" onClose={onClose} footer={<button className="btn btn-primary" onClick={onClose}>Cerrar</button>}>
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div className="card-title"><span>Nuevo mineral</span></div>
        <div className="form-grid">
          <div className="form-row"><label>Nombre</label><input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Cu (Cobre)" /></div>
          <div className="form-row"><label>Subtítulo (opcional)</label><input className="input" value={subtitulo} onChange={(e) => setSubtitulo(e.target.value)} placeholder="Laboratorio…" /></div>
        </div>
        <div className="form-grid">
          <div className="form-row"><label>Columnas</label>
            <select className="select" value={modo} onChange={(e) => setModo(e.target.value as 'abc' | 'prom')}>
              <option value="abc">A / B / C / Prom.</option>
              <option value="prom">Solo Prom. (como UCV)</option>
            </select>
          </div>
          <div className="form-row"><label>Color</label><input className="input" type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ height: 38, padding: 2 }} /></div>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => void agregar()} disabled={busy}>+ Agregar mineral</button>
      </div>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th>Orden</th><th>Mineral</th><th>Columnas</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {!minerales.length && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center' }}>Sin minerales.</td></tr>}
            {minerales.map((m) => (
              <tr key={m.id} style={{ opacity: m.activo ? 1 : .5 }}>
                <td className="mono">{m.orden}</td>
                <td><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: m.color ?? '#ccc', marginRight: 6 }} /><strong>{m.nombre}</strong>{m.subtitulo ? <span className="muted"> · {m.subtitulo}</span> : null}</td>
                <td>{m.modo === 'abc' ? 'A/B/C/Prom.' : 'Solo Prom.'}</td>
                <td>{m.activo ? '🟢 Activo' : '⚪ Oculto'}</td>
                <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <button className="btn btn-sm btn-ghost" onClick={() => abrirRenombrar(m)}>✎</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => void toggle(m)}>{m.activo ? 'Ocultar' : 'Mostrar'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small className="hint muted">Ocultar un mineral lo saca de la grilla sin borrar el histórico de análisis.</small>

      {renombrando && (
        <Modal title="✎ Renombrar mineral" size="sm" onClose={() => setRenombrando(null)} footer={
          <>
            <button className="btn btn-ghost" onClick={() => setRenombrando(null)}>Cancelar</button>
            <button className="btn btn-primary" onClick={() => void confirmarRenombrar()}>Guardar</button>
          </>
        }>
          <div className="form-row">
            <label>Nuevo nombre</label>
            <input className="input" autoFocus value={nuevoNombre} onChange={(e) => setNuevoNombre(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void confirmarRenombrar(); }} placeholder="Sn (Estaño)" />
          </div>
        </Modal>
      )}
    </Modal>
  );
}
