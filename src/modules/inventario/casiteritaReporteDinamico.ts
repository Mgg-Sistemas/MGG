/* ============================================================
   Software Product Line (GT + MGG) · Reporte Dinámico de Casiterita
   Motor PURO (sin Supabase ni React), modelado bajo la metodología
   de «Descarga de datos» de RRHH:
     · Ámbitos: Inventario Casiterita · Exportaciones y Lotes ·
                Recepciones / Libro PMP · Traslados GT ↔ MGG
     · Agrupación dinámica: Por N° de recepción · Por Aliado / Procedencia ·
       Por Exportación · Por Estado · Por Categoría · Por Mes · Detallado
     · Filtros por rango de fechas, recepción, aliado, estado, categoría y búsqueda libre
     · Selector de columnas con presets (Principales / Todas / Ninguna)
     · KPIs dinámicos y subtotales por grupo
   ============================================================ */

export type AmbitoCasiterita = 'inventario' | 'exportaciones' | 'recepciones' | 'traslados';

export type ModoAgrupacionCasiterita =
  | 'recepcion'
  | 'aliado'
  | 'exportacion'
  | 'estado'
  | 'categoria'
  | 'mes'
  | 'detallado';

export type FormatoPresentacionCasiterita = 'tabla' | 'fichas';
export type OrientacionCasiterita = 'landscape' | 'portrait';

export interface FilaReporteCasiterita {
  id: string;
  ambito: AmbitoCasiterita;
  item_orden: number | null;
  fecha: string; // YYYY-MM-DD o ''
  recepcion: string; // '#76', '#78', 'SIN RECEPCIÓN'
  aliado: string; // procedencia / centro / comprador / origen
  exportacion: string; // 'EXP-061', '—'
  codigo: string; // código lote / precinto / doc / ref
  categoria: string; // BIG BAG, TOBO, SACO, LOTE, ENTRADA, SALIDA...
  estado: string; // Disponible, En galpón, Despachado, Confirmado, Pendiente...
  n_analisis: string;
  precinto: string;
  peso_neto_kg: number;
  tara_kg: number; // negativo (ej. -1.5, -1, -0.5) o 0
  peso_casiterita_kg: number;
  tenor_sn_pct: number | null;
  peso_puro_sn_kg: number;
  tasa_usd: number | null;
  valor_usd: number;
  kg_mgg: number | null;
  resguardo_kg: number | null;
  muestras_kg: number | null;
  merma_kg: number | null;
  nota: string;
}

export interface CampoColumnaCasiterita {
  clave: keyof FilaReporteCasiterita;
  etiqueta: string;
  formato: 'texto' | 'numero' | 'moneda' | 'porcentaje' | 'fecha';
  alineacion: 'left' | 'center' | 'right';
  anchoExcel: number;
  ambitos?: AmbitoCasiterita[];
}

export const AMBITOS_CASITERITA: { id: AmbitoCasiterita; icon: string; label: string; hint: string }[] = [
  { id: 'inventario', icon: '⛏', label: 'Inventario Casiterita', hint: 'Inventario físico detallado de casiterita (Los Pinos / stock), por N° de recepción, aliado, tara y tenor Sn.' },
  { id: 'exportaciones', icon: '🚢', label: 'Exportaciones y Lotes', hint: 'Exportaciones y contenedores/lotes con ley SGS, precintos, muestras, merma y estado de despacho.' },
  { id: 'recepciones', icon: '📥', label: 'Recepciones y Libro PMP', hint: 'Recepciones cerradas y movimientos del libro de promedios (kg global, kg MGG, resguardo y costo).' },
  { id: 'traslados', icon: '🌐', label: 'Traslados GT ↔ MGG', hint: 'Envíos y traslados inter-sistema de casiterita entre Golden Touch y Mineral Group Guayana.' },
];

export const MODOS_AGRUPACION_CASITERITA: { id: ModoAgrupacionCasiterita; icon: string; label: string; ambitos?: AmbitoCasiterita[] }[] = [
  { id: 'recepcion', icon: '📋', label: 'Por N° de recepción' },
  { id: 'aliado', icon: '🏭', label: 'Por Aliado / Procedencia' },
  { id: 'exportacion', icon: '🚢', label: 'Por Exportación', ambitos: ['exportaciones'] },
  { id: 'estado', icon: '🟢', label: 'Por Estado' },
  { id: 'categoria', icon: '📦', label: 'Por Categoría / Tipo' },
  { id: 'mes', icon: '📅', label: 'Por Mes' },
  { id: 'detallado', icon: '📑', label: 'Detallado' },
];

export const CAMPOS_REPORTE_CASITERITA: CampoColumnaCasiterita[] = [
  { clave: 'item_orden', etiqueta: 'Ítem', formato: 'numero', alineacion: 'center', anchoExcel: 8, ambitos: ['inventario'] },
  { clave: 'recepcion', etiqueta: 'Recepción #', formato: 'texto', alineacion: 'center', anchoExcel: 14 },
  { clave: 'fecha', etiqueta: 'Fecha', formato: 'fecha', alineacion: 'center', anchoExcel: 13 },
  { clave: 'exportacion', etiqueta: 'Exportación', formato: 'texto', alineacion: 'center', anchoExcel: 15, ambitos: ['exportaciones'] },
  { clave: 'codigo', etiqueta: 'Lote / Ref.', formato: 'texto', alineacion: 'center', anchoExcel: 16, ambitos: ['exportaciones', 'traslados', 'recepciones'] },
  { clave: 'aliado', etiqueta: 'Aliado / Procedencia', formato: 'texto', alineacion: 'left', anchoExcel: 36 },
  { clave: 'categoria', etiqueta: 'Categoría / Tipo', formato: 'texto', alineacion: 'center', anchoExcel: 16 },
  { clave: 'estado', etiqueta: 'Estado', formato: 'texto', alineacion: 'center', anchoExcel: 15 },
  { clave: 'peso_neto_kg', etiqueta: 'Peso Neto (Kg)', formato: 'numero', alineacion: 'right', anchoExcel: 16 },
  { clave: 'tara_kg', etiqueta: 'Big bag / tobo', formato: 'numero', alineacion: 'right', anchoExcel: 14, ambitos: ['inventario'] },
  { clave: 'peso_casiterita_kg', etiqueta: 'Peso Casiterita (Kg)', formato: 'numero', alineacion: 'right', anchoExcel: 18 },
  { clave: 'n_analisis', etiqueta: '# Análisis', formato: 'texto', alineacion: 'center', anchoExcel: 18, ambitos: ['inventario'] },
  { clave: 'precinto', etiqueta: 'Precinto(s)', formato: 'texto', alineacion: 'left', anchoExcel: 22, ambitos: ['inventario', 'exportaciones'] },
  { clave: 'tenor_sn_pct', etiqueta: 'Tenor / Ley Sn %', formato: 'porcentaje', alineacion: 'right', anchoExcel: 16, ambitos: ['inventario', 'exportaciones'] },
  { clave: 'peso_puro_sn_kg', etiqueta: 'Peso Puro Sn (Kg)', formato: 'numero', alineacion: 'right', anchoExcel: 17, ambitos: ['inventario', 'exportaciones'] },
  { clave: 'kg_mgg', etiqueta: 'Kg MGG', formato: 'numero', alineacion: 'right', anchoExcel: 15, ambitos: ['exportaciones', 'recepciones'] },
  { clave: 'resguardo_kg', etiqueta: 'Resguardo (Kg)', formato: 'numero', alineacion: 'right', anchoExcel: 15, ambitos: ['recepciones'] },
  { clave: 'muestras_kg', etiqueta: 'Muestras (Kg)', formato: 'numero', alineacion: 'right', anchoExcel: 14, ambitos: ['exportaciones'] },
  { clave: 'merma_kg', etiqueta: 'Merma (Kg)', formato: 'numero', alineacion: 'right', anchoExcel: 14, ambitos: ['exportaciones'] },
  { clave: 'tasa_usd', etiqueta: 'Tasa ($/Kg)', formato: 'moneda', alineacion: 'right', anchoExcel: 14, ambitos: ['inventario', 'recepciones'] },
  { clave: 'valor_usd', etiqueta: 'Valor / Costo ($)', formato: 'moneda', alineacion: 'right', anchoExcel: 18, ambitos: ['inventario', 'exportaciones', 'recepciones'] },
  { clave: 'nota', etiqueta: 'Nota / Detalle', formato: 'texto', alineacion: 'left', anchoExcel: 36 },
];

export const CAMPOS_PRINCIPALES_POR_AMBITO: Record<AmbitoCasiterita, (keyof FilaReporteCasiterita)[]> = {
  inventario: ['item_orden', 'recepcion', 'peso_neto_kg', 'tara_kg', 'peso_casiterita_kg', 'aliado', 'n_analisis', 'tenor_sn_pct', 'peso_puro_sn_kg', 'valor_usd'],
  exportaciones: ['exportacion', 'codigo', 'fecha', 'aliado', 'estado', 'peso_casiterita_kg', 'tenor_sn_pct', 'peso_puro_sn_kg', 'precinto', 'valor_usd'],
  recepciones: ['recepcion', 'fecha', 'aliado', 'categoria', 'peso_casiterita_kg', 'kg_mgg', 'resguardo_kg', 'tasa_usd', 'valor_usd'],
  traslados: ['fecha', 'codigo', 'aliado', 'estado', 'peso_casiterita_kg', 'nota'],
};

export const round2 = (n: number) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;

export function normalizarTexto(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizarNumeroRecepcion(v: string | number | null | undefined, notaFallback?: string | null): string {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return `#${Math.floor(v)}`;
  const s = String(v ?? '').trim();
  if (s) {
    const m = s.match(/^(?:recepci[oó]n\s*)?#?\s*(\d+)$/i);
    return m ? `#${m[1]}` : s.toUpperCase();
  }
  const mn = String(notaFallback ?? '').match(/recepci[oó]n\s*#?\s*(\d+)/i);
  if (mn) return `#${mn[1]}`;
  return 'SIN RECEPCIÓN';
}

export function ordenNumeroRecepcion(rec: string): number {
  if (!rec || rec === 'SIN RECEPCIÓN') return Number.MAX_SAFE_INTEGER;
  const m = rec.match(/(\d+)/);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER - 1;
}

export interface FiltrosCasiteritaDinamico {
  desde?: string;
  hasta?: string;
  recepcionesSel?: string[];
  aliadosSel?: string[];
  estadosSel?: string[];
  categoriasSel?: string[];
  busqueda?: string;
}

export function filtrarFilasCasiterita(
  filas: readonly FilaReporteCasiterita[],
  filtros: FiltrosCasiteritaDinamico,
): FilaReporteCasiterita[] {
  const tokens = normalizarTexto(filtros.busqueda).split(/\s+/).filter(Boolean);
  return filas.filter((f) => {
    if (filtros.desde && f.fecha && f.fecha < filtros.desde) return false;
    if (filtros.hasta && f.fecha && f.fecha > filtros.hasta) return false;
    if ((filtros.desde || filtros.hasta) && !f.fecha) {
      // Si el usuario acotó un rango de fechas explícito, las filas sin fecha solo entran si no se pidió rango
      return false;
    }
    if (filtros.recepcionesSel?.length && !filtros.recepcionesSel.includes(f.recepcion)) return false;
    if (filtros.aliadosSel?.length && !filtros.aliadosSel.includes(f.aliado)) return false;
    if (filtros.estadosSel?.length && !filtros.estadosSel.includes(f.estado)) return false;
    if (filtros.categoriasSel?.length && !filtros.categoriasSel.includes(f.categoria)) return false;
    if (tokens.length) {
      const hay = normalizarTexto([
        f.recepcion, f.recepcion.replace(/^#/, ''), f.aliado, f.exportacion, f.codigo,
        f.categoria, f.estado, f.n_analisis, f.precinto, f.fecha, f.nota,
        f.peso_neto_kg, f.peso_casiterita_kg, f.tenor_sn_pct, f.valor_usd,
      ].join(' '));
      if (!tokens.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
}

export interface TotalesCasiterita {
  registros: number;
  pesoNetoKg: number;
  taraKg: number;
  pesoCasiteritaKg: number;
  pesoPuroSnKg: number;
  tenorPromPonderadoPct: number | null;
  valorUsd: number;
  kgMgg: number;
  resguardoKg: number;
}

export function calcularTotalesCasiterita(filas: readonly FilaReporteCasiterita[]): TotalesCasiterita {
  let pesoNetoKg = 0;
  let taraKg = 0;
  let pesoCasiteritaKg = 0;
  let pesoPuroSnKg = 0;
  let baseConTenorKg = 0;
  let snConTenorKg = 0;
  let valorUsd = 0;
  let kgMgg = 0;
  let resguardoKg = 0;

  for (const f of filas) {
    pesoNetoKg += Number(f.peso_neto_kg) || 0;
    taraKg += Number(f.tara_kg) || 0;
    pesoCasiteritaKg += Number(f.peso_casiterita_kg) || 0;
    pesoPuroSnKg += Number(f.peso_puro_sn_kg) || 0;
    if (f.tenor_sn_pct != null && Number.isFinite(f.tenor_sn_pct) && f.peso_casiterita_kg > 0) {
      baseConTenorKg += f.peso_casiterita_kg;
      snConTenorKg += (f.peso_casiterita_kg * f.tenor_sn_pct) / 100;
    }
    valorUsd += Number(f.valor_usd) || 0;
    kgMgg += Number(f.kg_mgg) || 0;
    resguardoKg += Number(f.resguardo_kg) || 0;
  }

  return {
    registros: filas.length,
    pesoNetoKg: round2(pesoNetoKg),
    taraKg: round2(taraKg),
    pesoCasiteritaKg: round2(pesoCasiteritaKg),
    pesoPuroSnKg: round2(pesoPuroSnKg),
    tenorPromPonderadoPct: baseConTenorKg > 0 ? round2((snConTenorKg / baseConTenorKg) * 100) : null,
    valorUsd: round2(valorUsd),
    kgMgg: round2(kgMgg),
    resguardoKg: round2(resguardoKg),
  };
}

export interface GrupoCasiterita {
  clave: string;
  titulo: string;
  filas: FilaReporteCasiterita[];
  totales: TotalesCasiterita;
}

function claveGrupoDe(f: FilaReporteCasiterita, modo: ModoAgrupacionCasiterita): string {
  switch (modo) {
    case 'recepcion': return f.recepcion || 'SIN RECEPCIÓN';
    case 'aliado': return f.aliado || 'SIN ALIADO';
    case 'exportacion': return f.exportacion && f.exportacion !== '—' ? f.exportacion : 'SIN EXPORTACIÓN';
    case 'estado': return f.estado || 'SIN ESTADO';
    case 'categoria': return f.categoria || 'SIN CATEGORÍA';
    case 'mes': return f.fecha ? f.fecha.slice(0, 7) : 'SIN FECHA';
    case 'detallado': return 'TODOS';
  }
}

export function agruparFilasCasiterita(
  filas: readonly FilaReporteCasiterita[],
  modo: ModoAgrupacionCasiterita,
): GrupoCasiterita[] {
  if (modo === 'detallado') {
    const ordenadas = [...filas].sort((a, b) =>
      ordenNumeroRecepcion(a.recepcion) - ordenNumeroRecepcion(b.recepcion)
      || (a.item_orden ?? Number.MAX_SAFE_INTEGER) - (b.item_orden ?? Number.MAX_SAFE_INTEGER)
      || (b.fecha || '').localeCompare(a.fecha || ''),
    );
    return ordenadas.length
      ? [{ clave: 'TODOS', titulo: 'LISTADO DETALLADO', filas: ordenadas, totales: calcularTotalesCasiterita(ordenadas) }]
      : [];
  }

  const mapa = new Map<string, FilaReporteCasiterita[]>();
  for (const f of filas) {
    const k = claveGrupoDe(f, modo);
    const list = mapa.get(k) ?? [];
    list.push(f);
    mapa.set(k, list);
  }

  const entradas = Array.from(mapa.entries()).map(([clave, list]) => {
    const ordenadas = [...list].sort((a, b) =>
      (a.item_orden ?? Number.MAX_SAFE_INTEGER) - (b.item_orden ?? Number.MAX_SAFE_INTEGER)
      || (b.fecha || '').localeCompare(a.fecha || '')
      || a.aliado.localeCompare(b.aliado, 'es'),
    );
    const titulo = modo === 'recepcion' && clave !== 'SIN RECEPCIÓN'
      ? `RECEPCIÓN ${clave}`
      : clave;
    return { clave, titulo, filas: ordenadas, totales: calcularTotalesCasiterita(ordenadas) };
  });

  entradas.sort((a, b) => {
    if (modo === 'recepcion') return ordenNumeroRecepcion(a.clave) - ordenNumeroRecepcion(b.clave) || a.clave.localeCompare(b.clave, 'es');
    if (modo === 'mes') return b.clave.localeCompare(a.clave);
    return b.totales.pesoCasiteritaKg - a.totales.pesoCasiteritaKg || a.clave.localeCompare(b.clave, 'es');
  });

  return entradas;
}

export function columnasDisponiblesAmbito(ambito: AmbitoCasiterita): CampoColumnaCasiterita[] {
  return CAMPOS_REPORTE_CASITERITA.filter((c) => !c.ambitos || c.ambitos.includes(ambito));
}

export function formatearCeldaCasiterita(f: FilaReporteCasiterita, col: CampoColumnaCasiterita): string {
  const val = f[col.clave];
  if (val == null || val === '') return '—';
  switch (col.formato) {
    case 'fecha': {
      const m = String(val).match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? `${m[3]}/${m[2]}/${m[1]}` : String(val);
    }
    case 'numero': {
      const n = Number(val);
      if (!Number.isFinite(n)) return '—';
      if (col.clave === 'item_orden') return String(Math.floor(n));
      return n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    case 'moneda': {
      const n = Number(val);
      if (!Number.isFinite(n)) return '—';
      return `$ ${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    case 'porcentaje': {
      const n = Number(val);
      if (!Number.isFinite(n)) return '—';
      return `${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
    }
    default:
      return String(val);
  }
}
