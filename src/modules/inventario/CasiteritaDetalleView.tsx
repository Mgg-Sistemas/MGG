/* ============================================================
   MGG · Inventario · Casiterita — Inventario Detallado (SnO₂)
   Vista dentro de ⛏ Casiterita (Los Pinos). Dos partes:
   · CasiteritaResumen  → banner valorizado (Peso Casiterita × Tasa) por centro/aliado
                          + botón «Inventario Detallado (SnO₂)».
   · CasiteritaDetalleView → la vista completa (con «← Volver»): tabla con precinto,
                          # análisis, prom, peso puro SN, tasa y valor, editable.
   ============================================================ */
import { CargaFilas, CargaModulo } from '@/shared/ui/CargaModulo';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { BotonPapeleraRegistros, EnviarRegistroPapelera } from '@/shared/ui/PapeleraRegistros';
import { cambiarPapeleraDetalle, papeleraDetalle } from './papeleraDetalle.repository';
import { EmptyState } from '@/shared/ui/EmptyState';
import { toast } from '@/shared/ui/Toast';
import { money } from '@/shared/lib/format';
import { useRealtime } from '@/shared/lib/useRealtime';
import { PESO_FACTOR } from '@/modules/recepciones/recepciones.repository';
import {
  listCasiteritaDetalle, crearCasiteritaDetalle, actualizarCasiteritaDetalle,
  sugerenciasCasiteritaDesdeCierre, listCierresParaTraer, totalRecepcionadoCasiterita,
  calcPesoCasiterita, calcPesoPuroSn, recepcionDeFila, ordenRecepcion, SIN_RECEPCION,
  type CasiteritaDetalle, type CasiteritaCategoria, type CasiteritaDetalleInput, type CasiteritaSugerencia, type CierreOpcion,
} from './casiteritaDetalle.repository';
import { getConsumoBigBagsDetallado, type ConsumoBigBagDetalle } from '@/modules/produccion/colada.repository';
import { filtrarCasiterita } from './casiteritaBusqueda';

const CAT_LABEL: Record<CasiteritaCategoria, string> = {
  bigbag: 'BIG BAG', saco: 'SACO', tobo: 'TOBO', hielo: 'BOLSA DE HIELO',
};
const CAT_ORDEN: CasiteritaCategoria[] = ['bigbag', 'saco', 'tobo', 'hielo'];

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const n2 = (v: number | null | undefined) =>
  v == null || !Number.isFinite(Number(v)) ? '—'
    : Number(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const parseNum = (s: string): number | null => {
  const t = String(s ?? '').trim().replace(/\./g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t.replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
};
const numInput = (v: number | null | undefined) =>
  v == null || !Number.isFinite(Number(v)) ? '' : String(v).replace('.', ',');

/** Valor de una fila = Peso Casiterita × Tasa (0 si no hay tasa). */
const valorFila = (d: CasiteritaDetalle) => round2(Number(d.peso_casiterita_kgs) * Number(d.tasa ?? 0));
/** Tara (negativa) de la fila: Peso Casiterita − Peso Neto (p. ej. -0,50 · -1,00 · -1,50). */
const taraFila = (d: CasiteritaDetalle) => round2((Number(d.peso_casiterita_kgs) || 0) - (Number(d.peso_neto_kgs) || 0));
const fmtFechaCorta = (iso: string | null | undefined) => {
  if (!iso) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
};

interface Grupo { peso: number; tara: number; casiterita: number; puro: number; valor: number; }
function agrupaPorProc(rows: CasiteritaDetalle[]): Map<string, Grupo> {
  const m = new Map<string, Grupo>();
  for (const d of rows) {
    const k = d.procedencia || '—';
    const g = m.get(k) ?? { peso: 0, tara: 0, casiterita: 0, puro: 0, valor: 0 };
    g.peso += Number(d.peso_neto_kgs) || 0;
    g.tara += taraFila(d);
    g.casiterita += Number(d.peso_casiterita_kgs) || 0;
    g.puro += Number(d.peso_puro_sn) || 0;
    g.valor += valorFila(d);
    m.set(k, g);
  }
  return m;
}

/* Tolerancia (Kg) para el descuadre detallado vs recepcionado: absorbe redondeos. */
const TOLERANCIA_KG = 0.01;

/** Total recepcionado (existencia del almacén SnO₂) con realtime; sirve de tope al detallado. */
function useRecepcionadoCasiterita(): number | null {
  const [recepcionado, setRecepcionado] = useState<number | null>(null);
  const cargar = useCallback(() => { totalRecepcionadoCasiterita().then(setRecepcionado).catch(() => setRecepcionado(null)); }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useRealtime(['existencias'], cargar);
  return recepcionado;
}

/**
 * Aviso NO bloqueante: el detallado que QUEDA no puede superar lo que hay en stock.
 *
 * Se compara el saldo, no el peso original: desde que la fundición descuenta la
 * casiterita que quema, el stock baja con cada colada mientras las filas del
 * detallado siguen enteras. Comparar peso contra stock daría un «exceso» igual a
 * todo lo fundido, que es justamente lo que sí está bien.
 */
function AlertaDescuadreCasiterita({ detallado, usado, recepcionado }: { detallado: number; usado: number; recepcionado: number | null }) {
  if (recepcionado == null) return null;
  const saldo = round2(detallado - usado);
  const exceso = round2(saldo - recepcionado);
  if (exceso <= TOLERANCIA_KG) return null;
  return (
    <div className="card" style={{ borderColor: 'var(--danger)', background: 'rgba(239,68,68,0.08)', marginBottom: '.8rem' }}>
      <div style={{ display: 'flex', gap: '.6rem', alignItems: 'flex-start' }}>
        <span style={{ fontSize: '1.25rem', lineHeight: 1 }}>⚠</span>
        <div style={{ fontSize: '.85rem' }}>
          <strong>El inventario detallado supera lo recepcionado.</strong> Verificá las cargas: el detallado (SnO₂) no debería dar <strong>más</strong> que el total recepcionado de casiterita.
          <div className="muted" style={{ marginTop: '.25rem' }}>
            Detallado <strong className="mono">{n2(detallado)}</strong> Kg
            {usado > TOLERANCIA_KG && <> · Fundido <strong className="mono">{n2(usado)}</strong> Kg · Saldo <strong className="mono">{n2(saldo)}</strong> Kg</>}
            {' '}· Recepcionado <strong className="mono">{n2(recepcionado)}</strong> Kg · Exceso <strong className="mono">{n2(exceso)}</strong> Kg
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Banner resumen (dentro de ⛏ Casiterita) ───────────── */
export function CasiteritaResumen({ onOpenDetalle, onOpenPmp }: { onOpenDetalle: () => void; onOpenPmp?: () => void }) {
  const [rows, setRows] = useState<CasiteritaDetalle[]>([]);
  const cargar = useCallback(() => { listCasiteritaDetalle().then(setRows).catch(() => setRows([])); }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useRealtime(['casiterita_detalle'], cargar);

  const grupos = useMemo(() => Array.from(agrupaPorProc(rows).entries()).sort((a, b) => a[0].localeCompare(b[0])), [rows]);
  const tot = useMemo(() => rows.reduce((a, d) => ({
    casiterita: a.casiterita + (Number(d.peso_casiterita_kgs) || 0),
    valor: a.valor + valorFila(d),
  }), { casiterita: 0, valor: 0 }), [rows]);
  const recepcionado = useRecepcionadoCasiterita();
  // Lo que ya se quemó en coladas: sin esto el aviso se dispararía solo, porque
  // el stock baja con cada fundición y las filas del detallado no.
  const [usado, setUsado] = useState(0);
  const cargarUsado = useCallback(() => {
    getConsumoBigBagsDetallado()
      .then((m) => setUsado(round2([...m.values()].reduce((a, c) => a + (Number(c.kg) || 0), 0))))
      .catch(() => setUsado(0));
  }, []);
  useEffect(() => { cargarUsado(); }, [cargarUsado]);
  useRealtime(['produccion_colada'], cargarUsado);

  return (
    <>
    <AlertaDescuadreCasiterita detallado={tot.casiterita} usado={usado} recepcionado={recepcionado} />
    <div className="card" style={{ marginBottom: '.8rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '.6rem', marginBottom: grupos.length ? '.6rem' : 0 }}>
        <div className="card-title" style={{ margin: 0 }}>⛏ Casiterita valorizada <span className="muted" style={{ fontWeight: 400, fontSize: '.8rem' }}>(Peso Casiterita × Tasa, por centro/aliado)</span></div>
        <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
          {onOpenPmp && <button className="btn btn-sm btn-ghost" onClick={onOpenPmp} title="Saldo global, inventario MGG, resguardo, PMP, lotes y exportaciones">📒 Libro de promedios y exportaciones</button>}
          <button className="btn btn-sm btn-primary" onClick={onOpenDetalle}>🔎 Inventario Detallado (SnO₂)</button>
        </div>
      </div>
      {grupos.length === 0 ? (
        <p className="hint muted" style={{ fontSize: '.82rem', margin: 0 }}>Sin registros. Entrá a <strong>Inventario Detallado (SnO₂)</strong> para cargar la mercancía o traerla desde una recepción.</p>
      ) : (
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.85rem', margin: 0 }}>
            <thead><tr>
              <th>PROCEDENCIA (centro / aliado)</th>
              <th style={{ textAlign: 'right' }}>PESO CASITERITA (Kg)</th>
              <th style={{ textAlign: 'right' }}>TASA prom.</th>
              <th style={{ textAlign: 'right' }}>VALOR</th>
            </tr></thead>
            <tbody>
              {grupos.map(([proc, g]) => (
                <tr key={proc}>
                  <td style={{ fontWeight: 700, textTransform: 'uppercase' }}>{proc}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{n2(g.casiterita)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{g.casiterita > 0 ? n2(round2(g.valor / g.casiterita)) : '—'}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(g.valor)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr style={{ background: 'rgba(255,138,0,0.12)' }}>
              <td style={{ fontWeight: 800 }}>TOTAL</td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(tot.casiterita)}</td>
              <td></td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{money(tot.valor)}</td>
            </tr></tfoot>
          </table>
        </div>
      )}
    </div>
    </>
  );
}

/* ───────────── Vista completa (con «← Volver») ───────────── */
export function CasiteritaDetalleView({ actor, actorName, canWrite, onClose }: {
  actor: string; actorName: string | null; canWrite: boolean; onClose: () => void;
}) {
  const [rows, setRows] = useState<CasiteritaDetalle[]>([]);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<CasiteritaDetalle | 'nuevo' | null>(null);
  const [traer, setTraer] = useState(false);
  const [borrar, setBorrar] = useState<CasiteritaDetalle | null>(null);

  const cargar = useCallback(() => {
    setLoading(true);
    listCasiteritaDetalle().then(setRows).catch(() => setRows([])).finally(() => setLoading(false));
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useRealtime(['casiterita_detalle'], cargar);

  // Consumo de cada big bag por las coladas (usado / saldo). Realtime con las coladas.
  const [consumo, setConsumo] = useState<Map<string, ConsumoBigBagDetalle>>(new Map());
  const cargarConsumo = useCallback(() => { getConsumoBigBagsDetallado().then(setConsumo).catch(() => setConsumo(new Map())); }, []);
  useEffect(() => { cargarConsumo(); }, [cargarConsumo]);
  useRealtime(['produccion_colada'], cargarConsumo);

  // Modo de vista: «recepcion» (igual al Drive, agrupado por Recepción #) o «procedencia».
  const [vista, setVista] = useState<'recepcion' | 'procedencia'>('recepcion');
  const [filtroRec, setFiltroRec] = useState<string>('');

  // Buscador por TODAS las características (recepción, precinto, análisis, procedencia,
  // categoría, pesos, tenor, tasa, valor, nota y hasta el estado usado/sin usar).
  const [q, setQ] = useState('');

  // Lista ordenada de recepciones existentes para los filtros rápidos (#72, #74, #75, #76, #77, #78…).
  const recepcionesDisponibles = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of rows) {
      const r = recepcionDeFila(d);
      counts.set(r, (counts.get(r) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => ordenRecepcion(a[0]) - ordenRecepcion(b[0]) || a[0].localeCompare(b[0]));
  }, [rows]);

  const visibles = useMemo(() => {
    const porTexto = filtrarCasiterita(rows, q, consumo);
    if (!filtroRec) return porTexto;
    return porTexto.filter((d) => recepcionDeFila(d) === filtroRec);
  }, [rows, q, consumo, filtroRec]);
  const buscando = q.trim() !== '' || filtroRec !== '';

  // Orden: por procedencia, luego por creación. Subtotales por procedencia.
  const ordenadas = useMemo(
    () => [...visibles].sort((a, b) => (a.procedencia || '').localeCompare(b.procedencia || '') || a.created_at.localeCompare(b.created_at)),
    [visibles],
  );
  // Agrupación por N° de recepción (orden Drive: #72 → #74 → #75 → #76 → #77 → #78, ítem 1..29).
  const gruposRecepcion = useMemo(() => {
    const m = new Map<string, {
      recepcion: string;
      items: CasiteritaDetalle[];
      peso: number; tara: number; casiterita: number; puro: number; valor: number; usado: number;
    }>();
    const sorted = [...visibles].sort((a, b) => {
      const ra = recepcionDeFila(a);
      const rb = recepcionDeFila(b);
      const cmpR = ordenRecepcion(ra) - ordenRecepcion(rb) || ra.localeCompare(rb);
      if (cmpR !== 0) return cmpR;
      const ia = a.item_orden ?? Number.MAX_SAFE_INTEGER;
      const ib = b.item_orden ?? Number.MAX_SAFE_INTEGER;
      if (ia !== ib) return ia - ib;
      return a.created_at.localeCompare(b.created_at);
    });
    for (const d of sorted) {
      const r = recepcionDeFila(d);
      const g = m.get(r) ?? { recepcion: r, items: [], peso: 0, tara: 0, casiterita: 0, puro: 0, valor: 0, usado: 0 };
      g.items.push(d);
      g.peso = round2(g.peso + (Number(d.peso_neto_kgs) || 0));
      g.tara = round2(g.tara + taraFila(d));
      g.casiterita = round2(g.casiterita + (Number(d.peso_casiterita_kgs) || 0));
      g.puro = round2(g.puro + (Number(d.peso_puro_sn) || 0));
      g.valor = round2(g.valor + valorFila(d));
      g.usado = round2(g.usado + (consumo.get(d.id)?.kg ?? 0));
      m.set(r, g);
    }
    return Array.from(m.values());
  }, [visibles, consumo]);

  // Subtotales y totales son de lo QUE SE VE: con un filtro puesto, un total de
  // todo el inventario debajo de tres filas es una trampa. El control de
  // descuadre de más abajo sí mira todo, porque eso no es una vista.
  const subtot = useMemo(() => agrupaPorProc(visibles), [visibles]);
  const tot = useMemo(() => visibles.reduce((a, d) => ({
    peso: round2(a.peso + (Number(d.peso_neto_kgs) || 0)),
    tara: round2(a.tara + taraFila(d)),
    casiterita: round2(a.casiterita + (Number(d.peso_casiterita_kgs) || 0)),
    puro: round2(a.puro + (Number(d.peso_puro_sn) || 0)),
    valor: round2(a.valor + valorFila(d)),
  }), { peso: 0, tara: 0, casiterita: 0, puro: 0, valor: 0 }), [visibles]);
  // Usado (por coladas) agregado por procedencia y total, para los saldos de los subtotales.
  const usadoPorProc = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of visibles) {
      const u = consumo.get(d.id)?.kg ?? 0;
      if (u <= 0) continue;
      const k = d.procedencia || '—';
      m.set(k, round2((m.get(k) ?? 0) + u));
    }
    return m;
  }, [visibles, consumo]);
  const totalUsado = useMemo(() => round2(visibles.reduce((a, d) => a + (consumo.get(d.id)?.kg ?? 0), 0)), [visibles, consumo]);
  const recepcionado = useRecepcionadoCasiterita();
  // El descuadre se mide contra TODO el inventario, no contra lo filtrado: es
  // un control de datos, no una vista.
  const casiteritaTotal = useMemo(() => round2(rows.reduce((a, d) => a + (Number(d.peso_casiterita_kgs) || 0), 0)), [rows]);
  const usadoTotal = useMemo(() => round2(rows.reduce((a, d) => a + (consumo.get(d.id)?.kg ?? 0), 0)), [rows, consumo]);

  // Filas + subtotal cuando cambia la procedencia.
  const filas: Array<{ tipo: 'dato'; d: CasiteritaDetalle } | { tipo: 'sub'; proc: string }> = [];
  ordenadas.forEach((d, i) => {
    filas.push({ tipo: 'dato', d });
    const sig = ordenadas[i + 1];
    if (!sig || (sig.procedencia || '') !== (d.procedencia || '')) filas.push({ tipo: 'sub', proc: d.procedencia || '—' });
  });

  const renderSaldo = (d: CasiteritaDetalle) => {
    const c = consumo.get(d.id);
    const total = round2(Number(d.peso_casiterita_kgs) || 0);
    if (!c || c.kg <= 0.01) return <span className="muted" style={{ fontSize: '.72rem' }}>{n2(total)} <span style={{ fontSize: '.66rem' }}>(sin usar)</span></span>;
    const saldo = round2(total - c.kg);
    return (
      <>
        <strong style={{ color: saldo <= 0.01 ? 'var(--danger)' : 'var(--warning, #f59e0b)' }}>{n2(saldo)}</strong>
        <div className="muted" style={{ fontSize: '.66rem' }}>usado {n2(c.kg)} · colada {c.coladas.map((x) => `#${x.num}`).join(', ')}</div>
      </>
    );
  };

  const COLS_PROC = 13;
  const COLS_REC = 12;
  let seqItem = 0;

  return (
    <div className="card">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '.6rem', marginBottom: '.8rem' }}>
        <button className="btn btn-sm btn-ghost" onClick={onClose}>← Volver</button>
        <div className="card-title" style={{ margin: 0 }}>⛏ Inventario Detallado (SnO₂) · Los Pinos</div>
        <div style={{ display: 'inline-flex', borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border, rgba(148,163,184,0.25))' }}>
          <button
            className={`btn btn-sm ${vista === 'recepcion' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ borderRadius: 0 }}
            onClick={() => setVista('recepcion')}
            title="Vista agrupada por N° de recepción igual a la hoja de Drive"
          >
            📋 Por N° de recepción
          </button>
          <button
            className={`btn btn-sm ${vista === 'procedencia' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ borderRadius: 0 }}
            onClick={() => setVista('procedencia')}
            title="Vista clásica agrupada por aliado / procedencia"
          >
            🏷 Por procedencia
          </button>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '.4rem' }}>
          {canWrite && <button className="btn btn-sm btn-ghost" onClick={() => setTraer(true)}>⬇ Traer desde recepción</button>}
          {canWrite && <button className="btn btn-sm btn-primary" onClick={() => setEditor('nuevo')}>+ Agregar</button>}
        </div>
      </div>

      <AlertaDescuadreCasiterita detallado={casiteritaTotal} usado={usadoTotal} recepcionado={recepcionado} />

      {/* Buscador por todas las características: quien busca no se acuerda de
          en qué columna estaba el dato, se acuerda del dato. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '.5rem', marginBottom: '.55rem' }}>
        <input
          className="input" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="🔎 Buscar por recepción (#76), análisis (#2916), procedencia, categoría, peso, tenor, precinto, nota…"
          style={{ flex: '1 1 320px', minWidth: 220 }}
        />
        {buscando && <button className="btn btn-sm btn-ghost" onClick={() => { setQ(''); setFiltroRec(''); }}>✕ Limpiar</button>}
        <BotonPapeleraRegistros acciones={papeleraDetalle} onChanged={cargar} />
        <span className="muted" style={{ fontSize: '.78rem' }}>
          {buscando ? <><strong>{visibles.length}</strong> de {rows.length} fila(s)</> : <>{rows.length} fila(s)</>}
        </span>
      </div>

      {/* Filtros rápidos por N° de recepción */}
      {recepcionesDisponibles.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '.35rem', marginBottom: '.65rem' }}>
          <span className="muted" style={{ fontSize: '.74rem', fontWeight: 600, marginRight: '.2rem' }}>Recepción #:</span>
          <button
            className={`btn btn-sm ${filtroRec === '' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ padding: '.2rem .55rem', fontSize: '.74rem' }}
            onClick={() => setFiltroRec('')}
          >
            Todas ({rows.length})
          </button>
          {recepcionesDisponibles.map(([rec, cnt]) => (
            <button
              key={rec}
              className={`btn btn-sm ${filtroRec === rec ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '.2rem .55rem', fontSize: '.74rem' }}
              onClick={() => setFiltroRec(filtroRec === rec ? '' : rec)}
            >
              {rec} <span style={{ opacity: 0.75 }}>({cnt})</span>
            </button>
          ))}
        </div>
      )}

      {vista === 'recepcion' ? (
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.82rem', margin: 0 }}>
            <thead><tr>
              <th style={{ textAlign: 'center', width: 52 }}>ITEMS</th>
              <th style={{ textAlign: 'center', width: 96 }}>RECEPCIÓN #</th>
              <th style={{ textAlign: 'right' }}>PESO NETO KGS</th>
              <th style={{ textAlign: 'right' }}>BIG BAG / TOBO</th>
              <th style={{ textAlign: 'right' }}>PESO CASITERITA KGS</th>
              <th>ALIADO / CENTRO DE ACOPIO</th>
              <th># ANÁLISIS</th>
              <th style={{ textAlign: 'right' }}>TENOR SN PROM%</th>
              <th style={{ textAlign: 'right' }}>PESO PURO SN</th>
              <th style={{ textAlign: 'right' }}>TASA</th>
              <th style={{ textAlign: 'right' }}>VALOR</th>
              <th style={{ textAlign: 'right' }}>SALDO / USADO</th>
              {canWrite && <th></th>}
            </tr></thead>
            <tbody>
              {loading ? (
                <CargaFilas columnas={COLS_REC + (canWrite ? 1 : 0)} etiqueta={"Cargando…"} />
              ) : !visibles.length ? (
                <tr><td colSpan={COLS_REC + (canWrite ? 1 : 0)}><EmptyState
                  message={buscando ? `Ninguna fila coincide con el filtro actual.` : 'Sin mercancía cargada. Usá «+ Agregar» o «Traer desde recepción».'}
                  icon={buscando ? '🔎' : '⛏'} /></td></tr>
              ) : gruposRecepcion.map((g) => (
                <Fragment key={`rec-${g.recepcion}`}>
                  {g.items.map((d, idx) => {
                    seqItem += 1;
                    const tara = taraFila(d);
                    const fechaTxt = fmtFechaCorta(d.fecha_analisis);
                    return (
                      <tr key={d.id}>
                        <td className="mono" style={{ textAlign: 'center', fontWeight: 700 }}>{d.item_orden ?? seqItem}</td>
                        {idx === 0 && (
                          <td
                            rowSpan={g.items.length}
                            className="mono"
                            style={{
                              textAlign: 'center',
                              verticalAlign: 'middle',
                              fontWeight: 800,
                              fontSize: '.9rem',
                              background: 'rgba(255,138,0,0.08)',
                              borderLeft: '2px solid rgba(255,138,0,0.45)',
                              borderRight: '1px solid rgba(148,163,184,0.2)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {g.recepcion}
                            <div className="muted" style={{ fontSize: '.66rem', fontWeight: 500, marginTop: 2 }}>
                              {g.items.length} ítem{g.items.length === 1 ? '' : 's'}
                            </div>
                          </td>
                        )}
                        <td className="mono" style={{ textAlign: 'right' }}>{n2(d.peso_neto_kgs)}</td>
                        <td className="mono" style={{ textAlign: 'right', background: 'rgba(16,185,129,0.09)', whiteSpace: 'nowrap' }}>
                          <span style={{ color: '#f87171', fontWeight: 700 }}>{n2(tara)}</span>
                          <div className="muted" style={{ fontSize: '.64rem' }}>{CAT_LABEL[d.categoria] ?? d.categoria}{d.cant > 1 ? ` ×${d.cant}` : ''}</div>
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(d.peso_casiterita_kgs)}</td>
                        <td style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                          {d.procedencia || '—'}
                          {(d.precinto || fechaTxt) && (
                            <div className="muted" style={{ fontSize: '.68rem', fontWeight: 400, textTransform: 'none', marginTop: 2 }}>
                              {fechaTxt && <span>Fecha: {fechaTxt}</span>}
                              {fechaTxt && d.precinto && ' · '}
                              {d.precinto && <span>Precinto: {d.precinto}</span>}
                            </div>
                          )}
                        </td>
                        <td className="muted" style={{ whiteSpace: 'nowrap' }}>{d.n_analisis || '—'}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{d.prom_sn != null ? `${n2(d.prom_sn)} %` : '—'}</td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(d.peso_puro_sn)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{d.tasa != null ? n2(d.tasa) : '—'}</td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(valorFila(d))}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{renderSaldo(d)}</td>
                        {canWrite && (
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <button className="btn btn-sm btn-ghost" onClick={() => setEditor(d)} title="Editar">✎</button>
                            <button className="btn btn-sm btn-ghost" onClick={() => setBorrar(d)} title="Borrar">🗑</button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  <tr key={`sub-rec-${g.recepcion}`} style={{ background: 'rgba(148,163,184,0.12)', borderBottom: '2px solid rgba(148,163,184,0.28)' }}>
                    <td colSpan={2} style={{ fontWeight: 800, textAlign: 'right', whiteSpace: 'nowrap' }}>
                      SUBTOTAL {g.recepcion === SIN_RECEPCION ? 'SIN RECEPCIÓN' : `RECEPCIÓN ${g.recepcion}`}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(g.peso)}</td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: '#f87171' }}>{n2(g.tara)}</td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(g.casiterita)}</td>
                    <td colSpan={3} className="muted" style={{ fontSize: '.74rem' }}>{g.items.length} ítem(s)</td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(g.puro)}</td>
                    <td></td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(g.valor)}</td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{g.usado > 0.01 ? n2(round2(g.casiterita - g.usado)) : '—'}</td>
                    {canWrite && <td></td>}
                  </tr>
                </Fragment>
              ))}
            </tbody>
            {visibles.length > 0 && (
              <tfoot><tr style={{ background: 'rgba(255,138,0,0.14)' }}>
                <td colSpan={2} style={{ fontWeight: 800, textAlign: 'right' }}>
                  {buscando ? <>TOTAL FILTRADO <span className="muted" style={{ fontWeight: 400, fontSize: '.72rem' }}>({visibles.length}/{rows.length})</span></> : 'TOTAL LOS PINOS'}
                </td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(tot.peso)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800, color: '#f87171' }}>{n2(tot.tara)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(tot.casiterita)}</td>
                <td colSpan={3} style={{ fontWeight: 700, fontSize: '.76rem' }}>
                  Total Existencia (Casiterita) Galpón Los Pinos
                </td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(tot.puro)}</td>
                <td></td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{money(tot.valor)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{totalUsado > 0.01 ? n2(round2(tot.casiterita - totalUsado)) : '—'}</td>
                {canWrite && <td></td>}
              </tr></tfoot>
            )}
          </table>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.82rem', margin: 0 }}>
            <thead><tr>
              <th style={{ textAlign: 'center' }}>RECEP.</th>
              <th>PRECINTO</th>
              <th># ANÁLISIS</th>
              <th>PROCEDENCIA</th>
              <th style={{ textAlign: 'center' }}>CATEGORÍA</th>
              <th style={{ textAlign: 'center' }}>CANT.</th>
              <th style={{ textAlign: 'right' }}>PESO NETO</th>
              <th style={{ textAlign: 'right' }}>PESO CASITERITA</th>
              <th style={{ textAlign: 'right' }}>Tenor SN Prom%</th>
              <th style={{ textAlign: 'right' }}>PESO PURO SN</th>
              <th style={{ textAlign: 'right' }}>TASA</th>
              <th style={{ textAlign: 'right' }}>VALOR</th>
              <th style={{ textAlign: 'right' }}>SALDO / USADO</th>
              {canWrite && <th></th>}
            </tr></thead>
            <tbody>
              {loading ? (
                <CargaFilas columnas={COLS_PROC + (canWrite ? 1 : 0)} etiqueta={"Cargando…"} />
              ) : !visibles.length ? (
                <tr><td colSpan={COLS_PROC + (canWrite ? 1 : 0)}><EmptyState
                  message={buscando ? `Ninguna fila coincide con el filtro actual.` : 'Sin mercancía cargada. Usá «+ Agregar» o «Traer desde recepción».'}
                  icon={buscando ? '🔎' : '⛏'} /></td></tr>
              ) : filas.map((f, i) => f.tipo === 'sub' ? (
                <tr key={`sub-${f.proc}-${i}`} style={{ background: 'rgba(148,163,184,0.10)' }}>
                  <td colSpan={6} style={{ fontWeight: 700, textAlign: 'right', textTransform: 'uppercase' }}>Subtotal {f.proc}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(subtot.get(f.proc)?.peso)}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(subtot.get(f.proc)?.casiterita)}</td>
                  <td></td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(subtot.get(f.proc)?.puro)}</td>
                  <td></td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(subtot.get(f.proc)?.valor ?? 0)}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{(() => { const u = usadoPorProc.get(f.proc) ?? 0; const cas = subtot.get(f.proc)?.casiterita ?? 0; return u > 0.01 ? n2(round2(cas - u)) : '—'; })()}</td>
                  {canWrite && <td></td>}
                </tr>
              ) : (
                <tr key={f.d.id}>
                  <td className="mono" style={{ textAlign: 'center', fontWeight: 700, whiteSpace: 'nowrap' }}>{recepcionDeFila(f.d) === SIN_RECEPCION ? '—' : recepcionDeFila(f.d)}</td>
                  <td style={{ fontWeight: 600 }}>{f.d.precinto || '—'}</td>
                  <td className="muted">{f.d.n_analisis || '—'}</td>
                  <td style={{ fontWeight: 700, textTransform: 'uppercase' }}>{f.d.procedencia || '—'}</td>
                  <td style={{ textAlign: 'center' }}>{CAT_LABEL[f.d.categoria] ?? f.d.categoria}</td>
                  <td className="mono" style={{ textAlign: 'center' }}>{f.d.cant}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{n2(f.d.peso_neto_kgs)}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(f.d.peso_casiterita_kgs)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{f.d.prom_sn != null ? `${n2(f.d.prom_sn)} %` : '—'}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(f.d.peso_puro_sn)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{f.d.tasa != null ? n2(f.d.tasa) : '—'}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(valorFila(f.d))}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{renderSaldo(f.d)}</td>
                  {canWrite && (
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="btn btn-sm btn-ghost" onClick={() => setEditor(f.d)} title="Editar">✎</button>
                      <button className="btn btn-sm btn-ghost" onClick={() => setBorrar(f.d)} title="Borrar">🗑</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            {visibles.length > 0 && (
              <tfoot><tr style={{ background: 'rgba(255,138,0,0.14)' }}>
                <td colSpan={6} style={{ fontWeight: 800, textAlign: 'right' }}>
                  {buscando ? <>TOTAL DE LO BUSCADO <span className="muted" style={{ fontWeight: 400, fontSize: '.72rem' }}>({visibles.length} de {rows.length})</span></> : 'TOTAL GENERAL'}
                </td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(tot.peso)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(tot.casiterita)}</td>
                <td></td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{n2(tot.puro)}</td>
                <td></td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{money(tot.valor)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{totalUsado > 0.01 ? n2(round2(tot.casiterita - totalUsado)) : '—'}</td>
                {canWrite && <td></td>}
              </tr></tfoot>
            )}
          </table>
        </div>
      )}

      {editor && (
        <EntradaModal
          entrada={editor === 'nuevo' ? null : editor}
          actor={actor} actorName={actorName}
          onClose={() => setEditor(null)}
          onSaved={() => { setEditor(null); cargar(); }}
        />
      )}
      {traer && (
        <TraerRecepcionModal
          actor={actor} actorName={actorName}
          onClose={() => setTraer(false)}
          onSaved={() => { setTraer(false); cargar(); }}
        />
      )}
      {borrar && (
        <EnviarRegistroPapelera nombre={`Entrada · ${borrar.procedencia || '—'}${borrar.precinto ? ` · ${borrar.precinto}` : ''}`}
          conAdjuntos={false} aviso="Al archivar se descontará el stock aportado por esta entrada."
          onClose={() => setBorrar(null)} onConfirm={async (motivo) => {
            await cambiarPapeleraDetalle(borrar.id, motivo);
            toast('Entrada enviada a la papelera', 'success');
            setBorrar(null);
            cargar();
          }} />
      )}
    </div>
  );
}

/* ───────────── Modal alta/edición de una entrada ───────────── */
type Draft = { recepcion: string; fecha_analisis: string; procedencia: string; precinto: string; n_analisis: string; categoria: CasiteritaCategoria; cant: string; peso_neto: string; prom_sn: string; tasa: string };
function EntradaModal({ entrada, actor, actorName, onClose, onSaved }: {
  entrada: CasiteritaDetalle | null; actor: string; actorName: string | null; onClose: () => void; onSaved: () => void;
}) {
  const [d, setD] = useState<Draft>(() => ({
    recepcion: entrada ? (recepcionDeFila(entrada) === SIN_RECEPCION ? '' : recepcionDeFila(entrada)) : '',
    fecha_analisis: entrada?.fecha_analisis ?? '',
    procedencia: entrada?.procedencia ?? '',
    precinto: entrada?.precinto ?? '',
    n_analisis: entrada?.n_analisis ?? '',
    categoria: entrada?.categoria ?? 'bigbag',
    cant: entrada?.cant == null ? '1' : String(entrada.cant),
    peso_neto: numInput(entrada?.peso_neto_kgs),
    prom_sn: numInput(entrada?.prom_sn ?? null),
    tasa: numInput(entrada?.tasa ?? null),
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof Draft, v: string) => setD((p) => ({ ...p, [k]: v }));

  const pesoNeto = parseNum(d.peso_neto) ?? 0;
  const cant = (parseNum(d.cant) ?? 0) > 0 ? Math.floor(parseNum(d.cant) as number) : 1;
  const prom = parseNum(d.prom_sn);
  const tasa = parseNum(d.tasa);
  const conservaPesoDrive = Boolean(
    entrada
    && round2(pesoNeto) === round2(Number(entrada.peso_neto_kgs))
    && d.categoria === entrada.categoria
    && cant === Number(entrada.cant),
  );
  const casiterita = conservaPesoDrive && entrada
    ? round2(Number(entrada.peso_casiterita_kgs))
    : calcPesoCasiterita(pesoNeto, d.categoria, cant);
  const puro = calcPesoPuroSn(prom, casiterita);
  const valor = round2(casiterita * (tasa ?? 0));

  async function guardar() {
    if (!d.procedencia.trim()) { setError('Indicá la procedencia (centro o aliado).'); return; }
    setError(null); setSaving(true);
    const input: CasiteritaDetalleInput = {
      grupo_id: entrada?.grupo_id ?? null,
      // De dónde vino esta fila. Si se pierde al editar, la recepción vuelve a
      // aparecer en «⬇ Traer desde recepción» y se importa dos veces: kilos
      // de casiterita duplicados.
      cierre_id: entrada?.cierre_id ?? null,
      recepcion: d.recepcion,
      item_orden: entrada?.item_orden ?? null,
      fecha_analisis: d.fecha_analisis || null,
      almacen: entrada?.almacen ?? undefined,
      nota: entrada?.nota ?? null,
      procedencia: d.procedencia, precinto: d.precinto, n_analisis: d.n_analisis,
      categoria: d.categoria, cant, peso_neto_kgs: pesoNeto,
      peso_casiterita_kgs_exacto: conservaPesoDrive && entrada ? Number(entrada.peso_casiterita_kgs) : null,
      prom_sn: prom, tasa,
    };
    try {
      if (entrada) await actualizarCasiteritaDetalle(entrada.id, input, actor, actorName);
      else await crearCasiteritaDetalle(input, actor, actorName);
      toast(entrada ? 'Entrada actualizada' : 'Entrada agregada', 'success');
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); setSaving(false); }
  }

  const footer = (
    <>
      <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cerrar</button>
      <button className="btn btn-primary" onClick={() => void guardar()} disabled={saving}>{saving ? 'Guardando…' : 'GUARDAR'}</button>
    </>
  );
  return (
    <Modal title={entrada ? '✎ Editar entrada (SnO₂)' : '+ Nueva entrada (SnO₂)'} size="lg" onClose={onClose} footer={footer}>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '.7rem' }}>
        <div className="form-row"><label>Recepción #</label><input className="input mono" value={d.recepcion} onChange={(e) => set('recepcion', e.target.value)} placeholder="Ej. #78" /></div>
        <div className="form-row"><label>Procedencia (centro / aliado)</label><input className="input" style={{ textTransform: 'uppercase' }} value={d.procedencia} onChange={(e) => set('procedencia', e.target.value)} placeholder="EL BURRO, ENDER MEJIA…" /></div>
        <div className="form-row"><label>N° de precinto</label><input className="input" value={d.precinto} onChange={(e) => set('precinto', e.target.value)} placeholder="Ej. 001234" /></div>
        <div className="form-row"><label># de análisis</label><input className="input" value={d.n_analisis} onChange={(e) => set('n_analisis', e.target.value)} placeholder="Ej. #2962 al #2967" /></div>
        <div className="form-row"><label>Fecha análisis</label><input className="input" type="date" value={d.fecha_analisis} onChange={(e) => set('fecha_analisis', e.target.value)} /></div>
        <div className="form-row"><label>Categoría</label>
          <select className="select" value={d.categoria} onChange={(e) => set('categoria', e.target.value as CasiteritaCategoria)}>
            {CAT_ORDEN.map((c) => <option key={c} value={c}>{CAT_LABEL[c]} (×{PESO_FACTOR[c]})</option>)}
          </select>
        </div>
        <div className="form-row"><label>Cantidad</label><input className="input mono" inputMode="numeric" value={d.cant} onChange={(e) => set('cant', e.target.value)} placeholder="1" /></div>
        <div className="form-row"><label>Peso Neto Kgs <span className="muted" style={{ fontWeight: 400 }}>(de la recepción)</span></label><input className="input mono" inputMode="decimal" value={d.peso_neto} onChange={(e) => set('peso_neto', e.target.value)} placeholder="0,00" /></div>
        <div className="form-row"><label>Prom SN (%)</label><input className="input mono" inputMode="decimal" value={d.prom_sn} onChange={(e) => set('prom_sn', e.target.value)} placeholder="Ej. 61,24" /></div>
        <div className="form-row"><label>Tasa (USD/Kg)</label><input className="input mono" inputMode="decimal" value={d.tasa} onChange={(e) => set('tasa', e.target.value)} placeholder="0,00" /></div>
      </div>
      <div className="card" style={{ marginTop: '.8rem', background: 'rgba(255,138,0,0.08)' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.5rem', fontSize: '.85rem' }}>
          <div>Peso Casiterita Kgs<br/><strong className="mono" style={{ fontSize: '1.05rem' }}>{n2(casiterita)}</strong><br/><span className="muted" style={{ fontSize: '.7rem' }}>{conservaPesoDrive ? `tara ${n2(round2(casiterita - pesoNeto))} kg (repesaje)` : `= ${n2(pesoNeto)} − ${PESO_FACTOR[d.categoria]}×${cant}`}</span></div>
          <div>Peso Puro SN<br/><strong className="mono" style={{ fontSize: '1.05rem' }}>{n2(puro)}</strong><br/><span className="muted" style={{ fontSize: '.7rem' }}>= Prom × Casiterita ÷ 100</span></div>
          <div>Valor<br/><strong className="mono" style={{ fontSize: '1.05rem' }}>{money(valor)}</strong><br/><span className="muted" style={{ fontSize: '.7rem' }}>= Casiterita × Tasa</span></div>
        </div>
      </div>
    </Modal>
  );
}

/* ───────────── Modal «Traer desde recepción» ───────────── */
type FilaTraer = Omit<CasiteritaSugerencia, 'tasa'> & { incluir: boolean; categoria: CasiteritaCategoria; cant: string; precinto: string; tasa: string };
function TraerRecepcionModal({ actor, actorName, onClose, onSaved }: {
  actor: string; actorName: string | null; onClose: () => void; onSaved: () => void;
}) {
  const [cierres, setCierres] = useState<CierreOpcion[]>([]);
  const [sel, setSel] = useState(''); // "cierre:<id>" (recepción cerrada)
  // Recepciones ya elegidas en ESTA sesión del modal: se quitan del desplegable para no
  // volver a elegir la misma dos veces (evita duplicados al cargar varias líneas).
  const [usadasSesion, setUsadasSesion] = useState<Set<string>>(new Set());
  const [filas, setFilas] = useState<FilaTraer[]>([]);
  const [cargando, setCargando] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Solo recepciones CERRADAS (las abiertas ya no tienen datos: se vaciaron al cerrar).
    listCierresParaTraer().then(setCierres).catch(() => setCierres([]));
  }, []);

  // Opciones del desplegable: las cerradas aún NO usadas en esta sesión. La actualmente
  // seleccionada se mantiene visible (es el valor del <select>) aunque ya esté marcada.
  const selId = sel.startsWith('cierre:') ? sel.slice('cierre:'.length) : '';
  const cierresDisponibles = cierres.filter((c) => c.id === selId || !usadasSesion.has(c.id));

  async function cargarSug(value: string) {
    setSel(value); setFilas([]); setError(null);
    if (!value) return;
    setCargando(true);
    try {
      const [, id] = value.split(':'); // value = "cierre:<id>"
      // Marca la recepción como elegida en la sesión: sale del desplegable para las próximas líneas.
      setUsadasSesion((s) => new Set(s).add(id));
      const sug = await sugerenciasCasiteritaDesdeCierre(id);
      setFilas(sug.map((s) => ({ ...s, incluir: s.peso_neto_kgs > 0, categoria: s.categoria_sug, cant: '1', precinto: '', tasa: s.tasa != null ? numInput(s.tasa) : '' })));
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo leer la recepción'); }
    finally { setCargando(false); }
  }
  const setFila = (i: number, patch: Partial<FilaTraer>) => setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const aGuardar = filas.filter((f) => f.incluir);

  // Trazabilidad del cierre seleccionado: grupo_id (tarjeta) + cierre_id (recepción puntual).
  // El cierre_id se guarda en cada fila para poder excluir la recepción del selector una
  // vez usada (no se vuelve a traer lo ya cargado).
  const { grupoIdGuardar, cierreIdGuardar, recepcionGuardar } = (() => {
    const [tipo, id] = sel.split(':');
    if (tipo === 'cierre') {
      const c = cierres.find((x) => x.id === id);
      return { grupoIdGuardar: c?.grupo_id ?? null, cierreIdGuardar: c?.id ?? null, recepcionGuardar: c?.numero ? `#${c.numero}` : null };
    }
    return { grupoIdGuardar: null, cierreIdGuardar: null, recepcionGuardar: null };
  })();

  async function guardar() {
    if (!aGuardar.length) { setError('Marcá al menos una procedencia.'); return; }
    setError(null); setSaving(true);
    try {
      for (const f of aGuardar) {
        const cant = (parseNum(f.cant) ?? 0) > 0 ? Math.floor(parseNum(f.cant) as number) : 1;
        await crearCasiteritaDetalle({
          grupo_id: grupoIdGuardar, cierre_id: cierreIdGuardar, recepcion: recepcionGuardar, procedencia: f.procedencia, precinto: f.precinto, n_analisis: f.n_analisis,
          categoria: f.categoria, cant, peso_neto_kgs: f.peso_neto_kgs, prom_sn: f.prom_sn, tasa: parseNum(f.tasa),
        }, actor, actorName);
      }
      toast(`${aGuardar.length} entrada(s) agregada(s)`, 'success');
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); setSaving(false); }
  }

  const footer = (
    <>
      <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cerrar</button>
      <button className="btn btn-primary" onClick={() => void guardar()} disabled={saving || !aGuardar.length}>{saving ? 'Guardando…' : `Guardar ${aGuardar.length || ''} fila(s)`}</button>
    </>
  );
  return (
    <Modal title="⬇ Traer desde recepción" size="xl" onClose={onClose} footer={footer}>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}
      <div className="form-row" style={{ maxWidth: 420, marginBottom: '.7rem' }}>
        <label>Recepción</label>
        <select className="select" value={sel} onChange={(e) => void cargarSug(e.target.value)}>
          <option value="">— elegí una recepción cerrada —</option>
          {cierresDisponibles.map((c) => <option key={c.id} value={`cierre:${c.id}`}>{c.grupo_nombre} · Cierre #{c.numero}</option>)}
        </select>
        <small className="hint muted" style={{ marginTop: '.25rem' }}>Se trae Peso Neto (seco), Prom SN y la tasa por procedencia; completá categoría y precinto. Incluye recepciones ya <strong>cerradas</strong>.</small>
      </div>
      {cargando ? <CargaModulo tipo="panel" etiqueta={"Leyendo recepción…"} /> : filas.length > 0 && (
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.8rem', margin: 0 }}>
            <thead><tr>
              <th style={{ textAlign: 'center' }}>✓</th>
              <th>PROCEDENCIA</th>
              <th style={{ textAlign: 'right' }}>PESO NETO</th>
              <th style={{ textAlign: 'right' }}>Tenor SN Prom%</th>
              <th style={{ textAlign: 'center' }}>CATEGORÍA</th>
              <th style={{ textAlign: 'center' }}>CANT.</th>
              <th>PRECINTO</th>
              <th style={{ textAlign: 'right' }}>TASA</th>
              <th style={{ textAlign: 'right' }}>PESO CASITERITA</th>
            </tr></thead>
            <tbody>
              {filas.map((f, i) => {
                const cant = (parseNum(f.cant) ?? 0) > 0 ? Math.floor(parseNum(f.cant) as number) : 1;
                const cas = calcPesoCasiterita(f.peso_neto_kgs, f.categoria, cant);
                return (
                  <tr key={f.procedencia + i} style={{ opacity: f.incluir ? 1 : 0.5 }}>
                    <td style={{ textAlign: 'center' }}><input type="checkbox" checked={f.incluir} onChange={(e) => setFila(i, { incluir: e.target.checked })} /></td>
                    <td style={{ fontWeight: 700, textTransform: 'uppercase' }}>{f.procedencia}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{n2(f.peso_neto_kgs)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{f.prom_sn != null ? `${n2(f.prom_sn)} %` : '—'}</td>
                    <td style={{ padding: 2 }}>
                      <select className="select" style={{ padding: '.2rem .3rem', fontSize: '.78rem' }} value={f.categoria} onChange={(e) => setFila(i, { categoria: e.target.value as CasiteritaCategoria })}>
                        {CAT_ORDEN.map((c) => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}
                      </select>
                    </td>
                    <td style={{ padding: 2 }}><input className="input mono" style={{ width: 52, textAlign: 'center', padding: '.2rem .3rem' }} inputMode="numeric" value={f.cant} onChange={(e) => setFila(i, { cant: e.target.value })} /></td>
                    <td style={{ padding: 2 }}><input className="input" style={{ width: 90, padding: '.2rem .3rem' }} value={f.precinto} onChange={(e) => setFila(i, { precinto: e.target.value })} placeholder="precinto" /></td>
                    <td style={{ padding: 2 }}><input className="input mono" style={{ width: 72, textAlign: 'right', padding: '.2rem .3rem' }} inputMode="decimal" value={f.tasa} onChange={(e) => setFila(i, { tasa: e.target.value })} placeholder="0,00" /></td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{n2(cas)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!cargando && sel && !filas.length && <p className="muted">Esta recepción no tiene procedencias con peso/análisis.</p>}
    </Modal>
  );
}
