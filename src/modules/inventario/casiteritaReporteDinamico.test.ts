import { describe, expect, it, vi } from 'vitest';
import {
  CAMPOS_PRINCIPALES_POR_AMBITO,
  agruparFilasCasiterita,
  calcularTotalesCasiterita,
  filtrarFilasCasiterita,
  normalizarNumeroRecepcion,
  type FilaReporteCasiterita,
} from './casiteritaReporteDinamico';
import {
  construirCasiteritaDinamicoCsv,
  construirCasiteritaDinamicoExcel,
  construirCasiteritaDinamicoPdf,
  construirCasiteritaDinamicoTxt,
  textoWhatsappCasiteritaDinamico,
  type MetadatosCasiteritaDinamico,
} from './casiteritaReporteDinamicoExport';

vi.mock('@/shared/lib/pdfLogo', () => ({
  loadLogoPdfEmpresa: async () => null,
  dibujarLogoPdf: vi.fn(),
  anchoLogoPdf: () => 0,
}));
vi.mock('@/shared/lib/reportePreview', () => ({ previewPdf: vi.fn(), previewExcelArchivo: vi.fn() }));

const muestra: FilaReporteCasiterita[] = [
  {
    id: '1', ambito: 'inventario', item_orden: 1, fecha: '2026-07-09', recepcion: '#72',
    aliado: 'PMGG04-A LOS PIJIGUAOS', exportacion: '—', codigo: 'Ítem 1', categoria: 'SACO',
    estado: 'En inventario', n_analisis: '', precinto: '', peso_neto_kg: 77, tara_kg: -0.5,
    peso_casiterita_kg: 76.5, tenor_sn_pct: 46.62, peso_puro_sn_kg: 35.66, tasa_usd: 18.74,
    valor_usd: 1433.61, kg_mgg: null, resguardo_kg: null, muestras_kg: null, merma_kg: null, nota: 'Drive 26-11-2026',
  },
  {
    id: '2', ambito: 'inventario', item_orden: 11, fecha: '2026-09-30', recepcion: '#76',
    aliado: 'P-MGG11-B LOS NEGRITOS AUTANA', exportacion: '—', codigo: 'Ítem 11', categoria: 'BIG BAG',
    estado: 'En inventario', n_analisis: '#2916 AL #2921', precinto: '=FORMULA', peso_neto_kg: 1595, tara_kg: -1.5,
    peso_casiterita_kg: 1593.5, tenor_sn_pct: 59.94, peso_puro_sn_kg: 955.14, tasa_usd: 18.74,
    valor_usd: 29862.19, kg_mgg: null, resguardo_kg: null, muestras_kg: null, merma_kg: null, nota: 'Lote 2 seco',
  },
];

describe('casiteritaReporteDinamico (SPL)', () => {
  it('normaliza números de recepción y extrae desde nota cuando falta columna directa', () => {
    expect(normalizarNumeroRecepcion('76')).toBe('#76');
    expect(normalizarNumeroRecepcion('#78')).toBe('#78');
    expect(normalizarNumeroRecepcion(null, 'Repesaje · recepción #74')).toBe('#74');
    expect(normalizarNumeroRecepcion(null, null)).toBe('SIN RECEPCIÓN');
  });

  it('filtra por rango de fechas, recepción, aliado y búsqueda libre', () => {
    expect(filtrarFilasCasiterita(muestra, { desde: '2026-09-01', hasta: '2026-09-30' }).map((f) => f.id)).toEqual(['2']);
    expect(filtrarFilasCasiterita(muestra, { recepcionesSel: ['#72'] }).map((f) => f.id)).toEqual(['1']);
    expect(filtrarFilasCasiterita(muestra, { busqueda: '#76 autana' }).map((f) => f.id)).toEqual(['2']);
  });

  it('agrupa por recepción en orden numérico y calcula totales ponderados', () => {
    const grupos = agruparFilasCasiterita(muestra, 'recepcion');
    expect(grupos.map((g) => g.clave)).toEqual(['#72', '#76']);
    const tot = calcularTotalesCasiterita(muestra);
    expect(tot.pesoNetoKg).toBe(1672);
    expect(tot.taraKg).toBe(-2);
    expect(tot.pesoCasiteritaKg).toBe(1670);
    expect(tot.tenorPromPonderadoPct).toBeCloseTo(59.33, 1);
  });

  it('genera PDF, Excel, CSV (blindado), TXT y WhatsApp (sin U+FE0F)', async () => {
    const grupos = agruparFilasCasiterita(muestra, 'recepcion');
    const totales = calcularTotalesCasiterita(muestra);
    const claves = CAMPOS_PRINCIPALES_POR_AMBITO.inventario;
    const meta: MetadatosCasiteritaDinamico = {
      ambito: 'inventario', agrupacion: 'recepcion', formato: 'tabla', orientacion: 'landscape',
    };

    const doc = await construirCasiteritaDinamicoPdf(grupos, totales, claves, meta);
    const pdfRaw = new TextDecoder('latin1').decode(doc.output('arraybuffer'));
    expect(pdfRaw).toContain('#72');
    expect(pdfRaw).toContain('#76');

    const xlsx = await construirCasiteritaDinamicoExcel(grupos, totales, claves, meta);
    expect(xlsx.byteLength).toBeGreaterThan(0);

    const csv = construirCasiteritaDinamicoCsv(grupos, [...claves, 'precinto']);
    expect(csv).toContain("'=FORMULA");
    expect(csv).toContain('#76');

    const txt = construirCasiteritaDinamicoTxt(grupos, totales, claves, meta);
    expect(txt).toContain('RECEPCIÓN #76');

    const wsp = textoWhatsappCasiteritaDinamico(grupos, totales, meta);
    expect(wsp).toContain('REPORTE CASITERITA');
    expect(wsp).toContain('1.670,00 Kg');
    expect(wsp).not.toContain('\uFE0F');
  });
});
