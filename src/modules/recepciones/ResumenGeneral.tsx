import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { dateTime } from '@/shared/lib/format';
import { useRealtime } from '@/shared/lib/useRealtime';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import {
  resumenGeneralLocal, fetchRecepcionesExternas, getAliasExternos, setAliasExterno,
  leerNumeroRecepcionActivo,
  guardarResumenSnapshot, listResumenSnapshots, eliminarResumenSnapshot,
  listTodosCierres, resumenDeCierre,
  type RecepcionGrupo, type ResumenCentro, type RecepcionFila, type ResumenExterno,
  type ResumenSnapshot, type ResumenSnapshotDatos, type RecepcionCierre,
} from './recepciones.repository';
import { CierreDetalleModal, ReabrirCierreModal } from './RecepcionesPage';
import { NombreUsuario } from '@/shared/ui/NombreUsuario';
import { empresaWhatsapp, kgWhatsapp, ResumenRecepcionWhatsapp } from './ResumenRecepcionWhatsapp';
import { ReporteDiaRecepcionesAcceso } from './ReporteDiarioRecepcionesModal';
import { filtrarRecepcionesPorPeso, MostrarRecepcionesCero } from './MostrarRecepcionesCero';
import { tituloRecepcionGeneral } from './numeroRecepcion';

const SISTEMA_EXTERNO = 'golden-touch';

/** 2 decimales es-VE con redondeo half-up (igual criterio que el resto de Recepciones). */
function n2(n: number | null | undefined): string {
  if (n == null || isNaN(n as number)) return '—';
  const r = Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  return r.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function sumar(rows: ResumenCentro[]) {
  return rows.reduce((a, c) => ({
    nRecepciones: a.nRecepciones + c.nRecepciones,
    totalKg: a.totalKg + c.totalKg,
    netoHumedo: a.netoHumedo + c.netoHumedo,
    netoSeco: a.netoSeco + c.netoSeco,
  }), { nRecepciones: 0, totalKg: 0, netoHumedo: 0, netoSeco: 0 });
}

function tieneDatos(c: ResumenCentro) {
  return c.nRecepciones > 0 || c.totalKg !== 0 || c.netoHumedo !== 0 || c.netoSeco !== 0;
}

/** Tabla de resumen por centro (solo lectura). Si `onRename` viene (y `aliasMap`),
 *  cada centro muestra un ✎ para renombrarlo localmente (solo el sistema externo). */
function TablaResumen({ rows, etiquetaTotal, aliasMap, onRename }: {
  rows: ResumenCentro[]; etiquetaTotal: string;
  aliasMap?: Record<string, string>; onRename?: (original: string, actual: string) => void;
}) {
  if (!rows.length) return <EmptyState message="Sin recepciones registradas." icon="📥" />;
  const t = sumar(rows);
  const display = (nombre: string) => aliasMap?.[nombre] ?? nombre;
  return (
    <div className="table-wrap">
      <table className="table" style={{ fontSize: '.9rem' }}>
        <thead>
          <tr>
            <th>Centro</th>
            <th style={{ textAlign: 'right' }}>Recepciones</th>
            <th style={{ textAlign: 'right' }}>Total recibido (Kg)</th>
            <th style={{ textAlign: 'right' }}>Neto húmedo</th>
            <th style={{ textAlign: 'right' }}>Neto seco</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td>
                <strong>{display(c.nombre)}</strong>
                {onRename && (
                  <button className="btn btn-sm btn-ghost" style={{ marginLeft: '.35rem', padding: '0 .3rem' }}
                    title="Renombrar este centro (solo local)" onClick={() => onRename(c.nombre, display(c.nombre))}>✎</button>
                )}
              </td>
              <td className="mono" style={{ textAlign: 'right' }}>{c.nRecepciones}</td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(c.totalKg)}</td>
              <td className="mono" style={{ textAlign: 'right' }}>{n2(c.netoHumedo)}</td>
              <td className="mono" style={{ textAlign: 'right' }}>{n2(c.netoSeco)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td style={{ fontWeight: 800 }}>{etiquetaTotal}</td>
            <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{t.nRecepciones}</td>
            <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(t.totalKg)} Kg</td>
            <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(t.netoHumedo)}</td>
            <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(t.netoSeco)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Histórico consolidado (solo lectura): TODAS las recepciones individuales, con su centro
 *  y —si aplica— la marca del sistema de origen. Guarda el historial completo. */
function HistorialTable({ filas }: { filas: Array<RecepcionFila & { origen?: string }> }) {
  if (!filas.length) return <EmptyState message="Sin recepciones en el historial." icon="📥" />;
  const total = filas.reduce((a, r) => a + r.peso_kg, 0);
  return (
    <div className="table-wrap">
      <table className="table" style={{ fontSize: '.86rem' }}>
        <thead>
          <tr>
            <th style={{ width: 60 }}>Item</th>
            <th>Fecha y hora</th>
            <th style={{ textAlign: 'right' }}>Peso (Kg)</th>
            <th>Procedencia</th>
            <th>Centro</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((r) => (
            <tr key={`${r.origen ?? 'mgg'}-${r.id}`}>
              <td className="mono">{r.item}</td>
              <td className="muted" style={{ fontSize: '.84rem' }}>{r.fecha ? dateTime(r.fecha) : '—'}</td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(r.peso_kg)}</td>
              <td><strong>{r.procedencia || '—'}</strong></td>
              <td>{r.centro}{r.origen ? <span className="badge" style={{ marginLeft: '.4rem' }}>{r.origen}</span> : null}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2} style={{ fontWeight: 800 }}>Total histórico · {filas.length} recepcion{filas.length === 1 ? '' : 'es'}</td>
            <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(total)} Kg</td>
            <td colSpan={2} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/**
 * RECEPCIÓN GENERAL (solo lectura): resumen por centro de TODAS las recepciones
 * locales (MGG) + las del otro sistema puente (Golden Touch), traídas vía Edge Function,
 * más el HISTÓRICO consolidado de cada recepción. No se edita nada acá; los datos se
 * cargan en cada centro (o en el sistema externo).
 */
export function ResumenGeneral({ grupo, onBack }: { grupo: RecepcionGrupo; onBack: () => void }) {
  const { user } = useSession();
  const { can, appUser } = usePermissions();
  const canWrite = can('recepciones', 'escritura');
  const actor = user?.email ?? 'sistema';
  const miNombre = appUser?.nombre?.trim() || user?.email || '';

  const [local, setLocal] = useState<ResumenCentro[]>([]);
  const [localRecs, setLocalRecs] = useState<RecepcionFila[]>([]);
  const [numeroLocal, setNumeroLocal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [externo, setExterno] = useState<ResumenExterno | null>(null);
  const [extLoading, setExtLoading] = useState(true);
  const [extError, setExtError] = useState<string | null>(null);
  // Alias LOCALES del sistema externo: { nombre_original → alias }.
  const [aliasExt, setAliasExt] = useState<Record<string, string>>({});
  // Rename en curso de un centro externo: { original, valor }.
  const [renExt, setRenExt] = useState<{ original: string; valor: string } | null>(null);
  // Histórico de "Guardar recepción" (snapshots del resumen por centro).
  const [snapshots, setSnapshots] = useState<ResumenSnapshot[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [verSnapId, setVerSnap] = useState<string | null>(null);
  const verSnap = snapshots.find((s) => s.id === verSnapId);
  // Histórico de recepciones CERRADAS por tarjeta (ej. Recepción N° 76 cerrada en EL BURRO AUTANA).
  const [cierres, setCierres] = useState<RecepcionCierre[]>([]);
  const [vistaGeneral, setVistaGeneral] = useState<'combinada' | 'activas' | string>('combinada');
  const [filtroCierres, setFiltroCierres] = useState('');
  const [verCierre, setVerCierre] = useState<RecepcionCierre | null>(null);
  const [reabrirCierreObj, setReabrirCierreObj] = useState<RecepcionCierre | null>(null);
  const [seleccion, setSeleccion] = useState<Record<string, boolean>>({});
  const [mostrarCeros, setMostrarCeros] = useState(false);

  const cargarLocal = useCallback(async () => {
    const d = await resumenGeneralLocal();
    setLocal(d.centros); setLocalRecs(d.recepciones); setNumeroLocal(d.numeroRecepcion);
  }, []);
  const cargarCierres = useCallback(async () => { try { setCierres(await listTodosCierres()); } catch { /* no bloquea */ } }, []);
  const cargarSnapshots = useCallback(async () => { try { setSnapshots(await listResumenSnapshots()); } catch { /* no bloquea el resumen */ } }, []);
  const cargarExterno = useCallback(async () => {
    setExtLoading(true); setExtError(null);
    try { setExterno(await fetchRecepcionesExternas(SISTEMA_EXTERNO)); }
    catch (e) { setExterno(null); setExtError(e instanceof Error ? e.message : 'No disponible'); }
    finally { setExtLoading(false); }
  }, []);
  const cargarAlias = useCallback(async () => {
    try { setAliasExt(await getAliasExternos(SISTEMA_EXTERNO)); } catch { /* si falla, se muestran los nombres originales */ }
  }, []);

  useEffect(() => {
    let c = false; setLoading(true);
    cargarLocal().catch((e) => { if (!c) toast(e instanceof Error ? e.message : 'Error al cargar', 'error'); })
      .finally(() => { if (!c) setLoading(false); });
    return () => { c = true; };
  }, [cargarLocal]);
  useEffect(() => { void cargarExterno(); }, [cargarExterno]);
  useEffect(() => { void cargarAlias(); }, [cargarAlias]);
  useEffect(() => { void cargarSnapshots(); }, [cargarSnapshots]);
  useEffect(() => { void cargarCierres(); }, [cargarCierres]);
  useRealtime(['recepciones', 'recepcion_pesajes', 'recepcion_grupos', 'recepcion_conciliaciones', 'recepcion_totales'], cargarLocal);
  useRealtime(['recepciones_centro_alias'], cargarAlias);
  useRealtime(['recepcion_resumen_snapshots'], cargarSnapshots);
  useRealtime(['recepcion_cierres'], cargarCierres);

  const alias = (nombre: string) => aliasExt[nombre] ?? nombre;

  async function guardarAliasExt() {
    if (!renExt) return;
    try {
      await setAliasExterno(SISTEMA_EXTERNO, renExt.original, renExt.valor, actor, miNombre);
      setRenExt(null); await cargarAlias();
      toast('Nombre del centro actualizado', 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo renombrar', 'error'); }
  }

  const gruposExternos = externo?.grupos ?? [];
  const numerosCerrados = Array.from(new Set(cierres.map((c) => c.numero))).sort((a, b) => b - a);
  const numReferencia = numeroLocal ?? externo?.grupos?.find((c) => c.numeroRecepcion)?.numeroRecepcion ?? numerosCerrados[0] ?? null;

  // Resuelve los centros MGG efectivos según la vista elegida:
  // - 'combinada' (por defecto): si un centro local ya cerró su recepción (0 activas), muestra su cierre de la
  //   recepción actual (o su cierre más reciente, p. ej. N° 76) para que nunca desaparezca de RECEPCIÓN GENERAL.
  // - 'activas': solo filas en curso sin incluir cerradas.
  // - 'num:<N>': muestra únicamente los centros que cerraron la Recepción N° <N>.
  let localEfectivo: ResumenCentro[] = local;
  let localRecsEfectivo: RecepcionFila[] = localRecs;
  let numeroFiltroCerrada: number | null = null;

  if (vistaGeneral.startsWith('num:')) {
    numeroFiltroCerrada = Number(vistaGeneral.slice(4)) || null;
    const cierresNum = cierres.filter((c) => c.numero === numeroFiltroCerrada);
    const resumidos = cierresNum.map((c) => {
      const r = resumenDeCierre(c);
      return {
        centro: { ...r.centro, id: `cierre:${c.id}`, nombre: `${r.centro.nombre} (Cerrada N° ${c.numero})` },
        recepciones: r.recepciones.map((f) => ({ ...f, centroId: `cierre:${c.id}` })),
      };
    });
    localEfectivo = resumidos.map((x) => x.centro);
    localRecsEfectivo = resumidos.flatMap((x) => x.recepciones);
  } else if (vistaGeneral === 'combinada' && cierres.length > 0) {
    const ultimoCierrePorGrupo = new Map<string, RecepcionCierre>();
    for (const c of cierres) {
      if (!c.grupo_id) continue;
      // Prioriza el cierre que coincida con numReferencia; si no, el más reciente del centro.
      const prev = ultimoCierrePorGrupo.get(c.grupo_id);
      if (!prev || (numReferencia != null && c.numero === numReferencia && prev.numero !== numReferencia)) {
        ultimoCierrePorGrupo.set(c.grupo_id, c);
      }
    }
    const recsExtras: RecepcionFila[] = [];
    localEfectivo = local.map((c) => {
      if (tieneDatos(c)) return c;
      const cierreCentro = ultimoCierrePorGrupo.get(c.id);
      if (!cierreCentro) return c;
      // Incluir si coincide con el número de referencia vigente o si no hay ningún centro local activo
      const hayLocalActivo = local.some(tieneDatos);
      if (hayLocalActivo && numReferencia != null && cierreCentro.numero !== numReferencia) return c;
      const r = resumenDeCierre(cierreCentro);
      recsExtras.push(...r.recepciones.map((f) => ({ ...f, centroId: c.id })));
      return {
        ...r.centro,
        id: c.id,
        nombre: `${c.nombre} (Cerrada N° ${cierreCentro.numero})`,
      };
    });
    localRecsEfectivo = [...localRecs, ...recsExtras];
  }

  const opciones = [
    ...localEfectivo.map((c) => ({ centro: c, clave: `mgg:${c.id}`, sistema: 'MGG', nombre: c.nombre })),
    ...(numeroFiltroCerrada == null
      ? gruposExternos.map((c) => ({ centro: c, clave: `gt:${c.id}`, sistema: 'GT', nombre: alias(c.nombre) }))
      : []),
  ];
  const incluido = (clave: string, centro: ResumenCentro) => seleccion[clave] ?? tieneDatos(centro);
  const localVisible = localEfectivo.filter((c) => incluido(`mgg:${c.id}`, c));
  const externoVisible = numeroFiltroCerrada == null ? gruposExternos.filter((c) => incluido(`gt:${c.id}`, c)) : [];
  const idsLocales = new Set(localVisible.map((c) => c.id));
  const nombresExternos = new Set(externoVisible.map((c) => c.nombre));
  const recepcionesLocales = localRecsEfectivo.filter((r) => r.centroId && idsLocales.has(r.centroId));
  const recepcionesExternas = (externo?.recepciones ?? []).filter((r) => nombresExternos.has(r.centro));

  // Histórico consolidado: recepciones locales (MGG) + externas (con alias aplicado), por fecha desc.
  const historial: Array<RecepcionFila & { origen?: string }> = [
    ...recepcionesLocales,
    ...recepcionesExternas.map((r) => ({ ...r, centro: alias(r.centro), origen: externo?.label ?? 'Externo' })),
  ].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));

  // Datos combinados (MGG + externo con alias) para el reporte imprimible por centro.
  const externoGruposAlias = externoVisible.map((g) => ({ ...g, nombre: alias(g.nombre) }));
  const centrosTotales = [...localVisible, ...externoGruposAlias];
  const totales = sumar(centrosTotales);
  const sinDatos = !centrosTotales.some(tieneDatos);
  const centrosConRecep = centrosTotales.filter((c) => c.nRecepciones > 0).length;
  const numeroActivo = numeroFiltroCerrada ?? numeroLocal ?? externoGruposAlias.find((c) => c.numeroRecepcion)?.numeroRecepcion ?? numReferencia ?? null;
  const mensaje = [
    `📥 *${tituloRecepcionGeneral([numeroActivo])}*`, '',
    `📦 *Recepciones:* ${totales.nRecepciones}`,
    `⚖ *Total recibido:* ${kgWhatsapp(totales.totalKg)}`,
    `💧 *Neto húmedo:* ${kgWhatsapp(totales.netoHumedo)}`,
    `☀ *Neto seco:* ${kgWhatsapp(totales.netoSeco)}`,
    '', '*Centros seleccionados*',
    ...centrosTotales.map((c, i) => {
      const sistema = i < localVisible.length ? 'MGG' : 'GT';
      const referencia = numeroActivo ? ` · Recepción N.º ${numeroActivo}` : '';
      return `🔹 *${c.nombre}* · ${sistema}${referencia}\n${c.nRecepciones} recepciones · ${kgWhatsapp(c.totalKg)} recibidos · ${kgWhatsapp(c.netoSeco)} neto seco`;
    }),
    '', empresaWhatsapp,
  ].join('\n');

  async function verReporte() {
    try {
      const { descargarReportePesoCentrosPdf } = await import('./reportePesoCentrosPdf');
      await descargarReportePesoCentrosPdf({ centros: centrosTotales, recepciones: historial, referencia: numeroActivo == null ? undefined : `RECEPCIÓN N.º ${numeroActivo}` });
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el reporte', 'error'); }
  }

  /** Congela el resumen de los centros seleccionados. */
  async function guardarRecepcion() {
    if (guardando || numeroActivo == null || !window.confirm(`¿Guardar el resumen de la recepción N.º ${numeroActivo}?`)) return;
    setGuardando(true);
    try {
      const vigente = await leerNumeroRecepcionActivo();
      if (vigente != null && vigente !== numeroActivo) {
        await cargarLocal();
        toast(`El número vigente cambió a ${vigente}. Confirma el guardado con el número actualizado.`, 'warning');
        return;
      }
      const datos: ResumenSnapshotDatos = {
        numeroRecepcion: numeroActivo,
        local: localVisible, externoLabel: externo?.label ?? null, externoGrupos: externoGruposAlias,
        externoAt: externo?.at ?? null, recepciones: historial,
      };
      const snap = await guardarResumenSnapshot(datos, null, actor, miNombre);
      await cargarSnapshots();
      toast(`Recepción N.º ${numeroActivo} guardada · Copia ${snap.numero}`, 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar la recepción', 'error'); }
    finally { setGuardando(false); }
  }

  /** Descarga el PDF (vista previa) de un snapshot ya guardado, con sus datos congelados. */
  async function descargarSnap(s: ResumenSnapshot) {
    try {
      const centros = [...(s.datos.local ?? []), ...(s.datos.externoGrupos ?? [])];
      const { descargarReportePesoCentrosPdf } = await import('./reportePesoCentrosPdf');
      const referencia = s.datos.numeroRecepcion ? `RECEPCIÓN N.º ${s.datos.numeroRecepcion} · COPIA ${s.numero}` : `COPIA N.º ${s.numero}`;
      await descargarReportePesoCentrosPdf({ centros, recepciones: s.datos.recepciones ?? [], referencia, fecha: s.fecha });
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'); }
  }

  async function borrarSnap(s: ResumenSnapshot) {
    if (!window.confirm(`¿Eliminar la recepción guardada N° ${s.numero}? Esta acción no se puede deshacer.`)) return;
    try { await eliminarResumenSnapshot(s.id, { actor, actorName: miNombre }); await cargarSnapshots(); toast('Recepción guardada eliminada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
  }

  // #3 · El otro sistema ya cerró/limpió su recepción → el externo (en vivo) llega vacío.
  // Para NO perderla de vista, mostramos la ÚLTIMA recepción guardada que tenga datos del
  // externo (copia congelada), con aviso de que es un respaldo.
  const ultimoSnapConExterno = snapshots.find((s) => (s.datos?.externoGrupos ?? []).length > 0) ?? null;
  const externoEnVivoVacio = !extLoading && !extError && (externo?.grupos?.length ?? 0) === 0;
  const externoRespaldo = externoEnVivoVacio ? ultimoSnapConExterno : null;

  return (
    <div>
      <div className="page-head">
        <div>
          <button className="btn btn-sm btn-ghost" onClick={onBack} style={{ marginBottom: '.4rem' }}>← Volver a recepciones</button>
          <h1 style={{ margin: 0 }}>📥 {grupo.nombre}</h1>
          <p className="hint muted" style={{ margin: 0 }}>
            Resumen de los centros seleccionados. Los datos se actualizan a partir de las recepciones y pesajes de cada centro.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          {canWrite && (
            <button className="btn btn-primary" onClick={() => void guardarRecepcion()} disabled={guardando || loading || extLoading || sinDatos || numeroActivo == null}
              title={numeroActivo == null ? 'Guarda primero el número en Conciliación o Totales' : undefined}>
              {guardando ? 'Guardando…' : '💾 Guardar recepción'}
            </button>
          )}
          <button className="btn btn-ghost" onClick={() => void verReporte()} disabled={loading || extLoading || sinDatos}>🖨 Reporte de peso · Vista previa</button>
          <ResumenRecepcionWhatsapp texto={mensaje} disabled={loading || extLoading || sinDatos} />
          <ReporteDiaRecepcionesAcceso />
        </div>
      </div>

      {cierres.length > 0 && (
        <div className="card" style={{ marginBottom: '1rem', display: 'flex', flexWrap: 'wrap', gap: '.6rem', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '.86rem' }}>📚 Vista en General:</strong>
            <select
              className="input"
              style={{ minWidth: 280 }}
              value={vistaGeneral}
              onChange={(e) => { setVistaGeneral(e.target.value); setSeleccion({}); }}
            >
              <option value="combinada">🔀 Activas + recepciones cerradas recientes{numReferencia ? ` (N° ${numReferencia})` : ''}</option>
              <option value="activas">🟢 Solo recepciones en curso (abiertas)</option>
              {numerosCerrados.map((n) => (
                <option key={n} value={`num:${n}`}>🔒 Solo Recepción cerrada N° {n}</option>
              ))}
            </select>
          </div>
          <span className="muted" style={{ fontSize: '.78rem' }}>
            {cierres.length} recepción(es) cerrada(s) en el histórico · No desaparecen al cerrarse.
          </span>
        </div>
      )}

      {opciones.length > 0 && (
        <details className="card" style={{ marginBottom: '1.25rem', minWidth: 0 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 700, marginBottom: '.65rem' }}>
            Centros para mostrar <span className="badge">{centrosTotales.length} de {opciones.length}</span>
          </summary>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', marginBottom: '.65rem' }}>
            <button className="btn btn-sm btn-ghost" onClick={() => setSeleccion({})}>Centros con datos</button>
            <button className="btn btn-sm btn-ghost" onClick={() => setSeleccion(Object.fromEntries(opciones.map(({ clave }) => [clave, true])))}>Marcar todos</button>
            <button className="btn btn-sm btn-ghost" onClick={() => setSeleccion(Object.fromEntries(opciones.map(({ clave }) => [clave, false])))}>Desmarcar todos</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: '.55rem' }}>
            {opciones.map(({ centro, clave, sistema, nombre }) => (
              <label key={clave} style={{ display: 'flex', alignItems: 'center', gap: '.45rem' }}>
                <input type="checkbox" checked={incluido(clave, centro)} onChange={(e) => {
                  const checked = e.currentTarget.checked;
                  setSeleccion((prev) => ({ ...prev, [clave]: checked }));
                }} />
                <span className="badge">{sistema}</span>
                <span>{nombre}{!tieneDatos(centro) && <small className="muted"> · Sin datos</small>}</span>
              </label>
            ))}
          </div>
        </details>
      )}

      {loading || extLoading ? <CargaModulo tipo="tarjetas" etiqueta="Cargando totales de recepción general…" /> : (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
        <div className="card" style={{ margin: 0 }}>
          <div className="muted" style={{ fontSize: '.78rem' }}>Total recibido (MGG + externo)</div>
          <div className="mono" style={{ fontSize: '1.5rem', fontWeight: 800 }}>{n2(totales.totalKg)} <span style={{ fontSize: '.9rem', fontWeight: 600 }}>Kg</span></div>
        </div>
        <div className="card" style={{ margin: 0 }}>
          <div className="muted" style={{ fontSize: '.78rem' }}>Neto seco total (MGG + externo)</div>
          <div className="mono" style={{ fontSize: '1.5rem', fontWeight: 800 }}>{n2(totales.netoSeco)} <span style={{ fontSize: '.9rem', fontWeight: 600 }}>Kg</span></div>
        </div>
        <div className="card" style={{ margin: 0 }}>
          <div className="muted" style={{ fontSize: '.78rem' }}>Centros con recepciones</div>
          <div className="mono" style={{ fontSize: '1.5rem', fontWeight: 800 }}>{centrosConRecep}</div>
        </div>
      </div>
      )}

      {/* ───────── MGG (todos los centros) ───────── */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div className="card-title">🏭 Recepciones MGG</div>
        {loading ? <CargaModulo tipo="tabla" etiqueta={"Cargando…"} /> : <TablaResumen rows={localVisible} etiquetaTotal="Total MGG" />}
      </div>

      {/* ───────── Sistema externo (puente · solo lectura) ───────── */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <span>🌐 {externo?.label ?? 'Golden Touch'} · sistema externo <span className="badge" style={{ marginLeft: '.35rem' }}>Solo lectura</span></span>
          <button className="btn btn-sm btn-ghost" onClick={() => void cargarExterno()} disabled={extLoading}>{extLoading ? 'Trayendo…' : '↻ Actualizar'}</button>
        </div>
        {extLoading ? (
          <CargaModulo tipo="tabla" etiqueta="Cargando recepciones del sistema externo…" />
        ) : extError ? (
          <div className="card" style={{ borderColor: 'var(--warning, #d19a00)', margin: 0 }}>
            <strong>⚠ Sistema externo no disponible.</strong>
            <div className="muted" style={{ fontSize: '.82rem', marginTop: '.25rem' }}>{extError}</div>
            <div className="muted" style={{ fontSize: '.78rem', marginTop: '.35rem' }}>
              Verificá que la Edge Function <code>recepciones-externas</code> esté desplegada y que estén los secretos <code>GT_URL</code> / <code>GT_SERVICE_KEY</code>.
            </div>
          </div>
        ) : externoRespaldo ? (
          <>
            <div className="card" style={{ borderColor: 'var(--brand, #ff8a00)', margin: 0, marginBottom: '.6rem' }}>
              <strong>ℹ El sistema externo ya no reporta recepciones</strong> <span className="muted">(las cerró o limpió en su sistema).</span>
              <div className="muted" style={{ fontSize: '.82rem', marginTop: '.25rem' }}>
                Mostrando la <strong>última recepción guardada</strong> con datos del externo:
                N° {externoRespaldo.numero} · {externoRespaldo.fecha ? dateTime(externoRespaldo.fecha) : '—'} <span className="badge" style={{ marginLeft: '.35rem' }}>Copia guardada</span>
              </div>
            </div>
            <TablaResumen rows={externoRespaldo.datos.externoGrupos ?? []} etiquetaTotal={`Total ${externoRespaldo.datos.externoLabel ?? 'externo'} (guardado)`} />
          </>
        ) : (
          <>
            <TablaResumen rows={externoVisible} etiquetaTotal={`Total ${externo?.label ?? 'externo'}`}
              aliasMap={aliasExt} onRename={canWrite ? (original, actualVal) => setRenExt({ original, valor: actualVal }) : undefined} />
            {externo && (
              <div className="muted" style={{ fontSize: '.72rem', marginTop: '.4rem' }}>
                Datos traídos del sistema externo en vivo (solo lectura){canWrite ? '; solo podés renombrar el centro localmente con ✎ (no cambia el sistema de origen).' : '. No se pueden editar desde acá.'}
              </div>
            )}
          </>
        )}
      </div>

      {/* ───────── Histórico consolidado de TODAS las recepciones (MGG + externo) ───────── */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
          <span>📜 Historial de los centros seleccionados <span className="badge" style={{ marginLeft: '.35rem' }}>Solo lectura</span></span>
          <MostrarRecepcionesCero marcado={mostrarCeros} onChange={setMostrarCeros} />
        </div>
        {loading ? <CargaModulo tipo="tabla" etiqueta={"Cargando…"} /> : <HistorialTable filas={filtrarRecepcionesPorPeso(historial, mostrarCeros)} />}
      </div>

      {/* ───────── Histórico global de recepciones CERRADAS (por tarjeta) ───────── */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <span>🔒 Histórico de recepciones cerradas <span className="badge" style={{ marginLeft: '.35rem' }}>{cierres.length}</span></span>
          {cierres.length > 0 && (
            <input
              type="search"
              className="input"
              style={{ width: 250, fontSize: '.82rem' }}
              placeholder="Buscar por N° (ej. 76) o centro…"
              value={filtroCierres}
              onChange={(e) => setFiltroCierres(e.target.value)}
            />
          )}
        </div>
        {cierres.length === 0 ? (
          <EmptyState message="Todavía no hay recepciones cerradas en el histórico." icon="🔒" />
        ) : (() => {
          const q = filtroCierres.trim().toLowerCase();
          const filtrados = q
            ? cierres.filter((c) =>
                String(c.numero).includes(q) ||
                (c.grupo_nombre ?? '').toLowerCase().includes(q) ||
                (c.actor_name ?? c.actor ?? '').toLowerCase().includes(q),
              )
            : cierres;
          return (
            <div className="table-wrap">
              <table className="table" style={{ fontSize: '.86rem' }}>
                <thead>
                  <tr>
                    <th style={{ width: 85 }}>N°</th>
                    <th>Centro</th>
                    <th>Fecha de cierre</th>
                    <th style={{ textAlign: 'right' }}>Recep.</th>
                    <th style={{ textAlign: 'right' }}>Total (Kg)</th>
                    <th style={{ textAlign: 'right' }}>Neto seco</th>
                    <th style={{ textAlign: 'right' }}>Tasa final</th>
                    <th>Cerró</th>
                    <th style={{ textAlign: 'right' }}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {!filtrados.length ? (
                    <tr><td colSpan={9} className="muted" style={{ textAlign: 'center' }}>Sin cierres que coincidan con la búsqueda.</td></tr>
                  ) : filtrados.map((c) => {
                    const r = resumenDeCierre(c).centro;
                    return (
                      <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => setVerCierre(c)}>
                        <td className="mono"><strong>N° {c.numero}</strong></td>
                        <td><strong>{c.grupo_nombre || '—'}</strong></td>
                        <td className="muted" style={{ fontSize: '.82rem' }}>{dateTime(c.fecha)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{r.nRecepciones}</td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(r.totalKg)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{n2(r.netoSeco)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{c.tasa_final != null ? `$ ${n2(c.tasa_final)}` : '—'}</td>
                        <td className="muted" style={{ fontSize: '.78rem' }}>{c.actor_name || c.actor || '—'}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                          <button className="btn btn-sm btn-ghost" onClick={() => setVerCierre(c)} title="Ver detalle del cierre">👁 Ver</button>
                          <button className="btn btn-sm btn-ghost" onClick={() => { setVistaGeneral(`num:${c.numero}`); setSeleccion({}); }} title="Filtrar arriba por esta recepción">📊 En General</button>
                          {canWrite && (
                            <button className="btn btn-sm btn-warning" onClick={() => setReabrirCierreObj(c)} title="Volver a abrir esta recepción indicando el motivo">🔓 Reabrir</button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}
      </div>

      {/* ───────── Recepciones GUARDADAS (snapshots del resumen por centro) ───────── */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <span>💾 Recepciones guardadas <span className="badge" style={{ marginLeft: '.35rem' }}>{snapshots.length}</span></span>
          <span className="muted" style={{ fontSize: '.72rem', fontWeight: 400 }}>Cada «Guardar recepción» congela el resumen de arriba; queda aunque el sistema externo lo cierre.</span>
        </div>
        {snapshots.length === 0 ? (
          <EmptyState message="Aún no guardaste ninguna recepción. Usá 💾 Guardar recepción arriba." icon="💾" />
        ) : (
          <div className="table-wrap">
            <table className="table" style={{ fontSize: '.86rem' }}>
              <thead>
                <tr>
                  <th style={{ width: 90 }}>N.º recepción</th>
                  <th>Guardado</th>
                  <th style={{ textAlign: 'right' }}>Total (Kg)</th>
                  <th style={{ textAlign: 'right' }}>Neto seco</th>
                  <th style={{ textAlign: 'right' }}>Centros</th>
                  <th style={{ textAlign: 'right' }}>Recep.</th>
                  <th style={{ textAlign: 'right' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {snapshots.map((s) => (
                  <tr key={s.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{s.datos.numeroRecepcion ?? '—'}</td>
                    <td className="muted" style={{ fontSize: '.84rem' }}>
                      {s.fecha ? dateTime(s.fecha) : '—'}
                      {s.actor_name ? <div style={{ fontSize: '.74rem' }}><NombreUsuario nombre={s.actor_name} /></div> : null}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(s.total_kg)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{n2(s.total_seco)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{s.n_centros ?? '—'}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{s.n_recepciones ?? '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="btn btn-sm btn-ghost" onClick={() => setVerSnap(s.id)} title="Ver el detalle guardado">👁 Ver</button>
                      <button className="btn btn-sm btn-ghost" onClick={() => void descargarSnap(s)} title="Descargar PDF (vista previa)">🖨</button>
                      {canWrite && <button className="btn btn-sm btn-ghost" onClick={() => void borrarSnap(s)} title="Eliminar recepción guardada">🗑</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {verSnap && (
        <Modal title={verSnap.datos.numeroRecepcion ? `Recepción guardada · N.º ${verSnap.datos.numeroRecepcion}` : `Copia guardada · N.º ${verSnap.numero}`} size="lg" onClose={() => setVerSnap(null)} footer={
          <>
            <button className="btn btn-ghost" onClick={() => void descargarSnap(verSnap)}>🖨 Descargar PDF</button>
            <button className="btn btn-primary" onClick={() => setVerSnap(null)}>Cerrar</button>
          </>
        }>
          <p className="muted" style={{ marginTop: 0, fontSize: '.82rem' }}>
            Guardado el {verSnap.fecha ? dateTime(verSnap.fecha) : '—'}{verSnap.actor_name ? <> por <NombreUsuario nombre={verSnap.actor_name} /></> : null}. Copia <strong>congelada</strong>; no se edita.
          </p>
          <div className="card-title" style={{ fontSize: '.9rem' }}>🏭 MGG</div>
          <TablaResumen rows={verSnap.datos.local ?? []} etiquetaTotal="Total MGG" />
          {(verSnap.datos.externoGrupos ?? []).length > 0 && (
            <>
              <div className="card-title" style={{ fontSize: '.9rem', marginTop: '1rem' }}>🌐 {verSnap.datos.externoLabel ?? 'Externo'}</div>
              <TablaResumen rows={verSnap.datos.externoGrupos ?? []} etiquetaTotal={`Total ${verSnap.datos.externoLabel ?? 'externo'}`} />
            </>
          )}
          <div className="card-title" style={{ fontSize: '.9rem', marginTop: '1rem' }}>📜 Historial congelado</div>
          <HistorialTable filas={verSnap.datos.recepciones ?? []} />
        </Modal>
      )}

      {renExt && (
        <Modal title="Renombrar centro externo" size="sm" onClose={() => setRenExt(null)} footer={
          <>
            <button className="btn btn-ghost" onClick={() => setRenExt(null)}>Cancelar</button>
            <button className="btn btn-primary" onClick={() => void guardarAliasExt()}>Guardar</button>
          </>
        }>
          <div className="form-row">
            <label>Nombre del centro <span className="muted" style={{ fontWeight: 400 }}>(original: {renExt.original})</span></label>
            <input className="input" autoFocus value={renExt.valor}
              onChange={(e) => setRenExt((s) => (s ? { ...s, valor: e.target.value } : s))}
              onKeyDown={(e) => { if (e.key === 'Enter') void guardarAliasExt(); }} />
          </div>
          <small className="hint muted">Solo cambia cómo se <strong>muestra</strong> acá y en el reporte; no toca el sistema de origen. Dejalo vacío para volver al nombre original.</small>
        </Modal>
      )}
      {verCierre && (
        <CierreDetalleModal
          cierre={verCierre}
          canWrite={canWrite}
          onReabrir={canWrite ? () => { const c = verCierre; setVerCierre(null); setReabrirCierreObj(c); } : undefined}
          onClose={() => setVerCierre(null)}
        />
      )}
      {reabrirCierreObj && (
        <ReabrirCierreModal
          cierre={reabrirCierreObj}
          actor={actor}
          miNombre={miNombre}
          onReabierta={async () => {
            setReabrirCierreObj(null);
            await Promise.all([cargarLocal(), cargarCierres()]);
          }}
          onClose={() => setReabrirCierreObj(null)}
        />
      )}
    </div>
  );
}
