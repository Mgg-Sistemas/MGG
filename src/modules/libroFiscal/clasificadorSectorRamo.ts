export interface SectorRamoOrdenanza {
  clave: string;
  sector: string;
  ramo: string;
}

/**
 * Ramos oficiales del Clasificador Armonizado de Actividades Económicas
 * según Gaceta Municipal de Caroní N° 018/2024 (págs. 6–13).
 */
export const RAMOS_ORDENANZA: readonly SectorRamoOrdenanza[] = [
  { clave: '2.1', sector: 'SECUNDARIO', ramo: 'Industria y/o Manufactura' },
  { clave: '2.2', sector: 'SECUNDARIO', ramo: 'Construcción' },
  {
    clave: '2.3',
    sector: 'SECUNDARIO',
    ramo: 'Construcción y servicios a la industria petrolera, petroquímica y similares',
  },
  { clave: '3.1', sector: 'TERCIARIO', ramo: 'Comercio al Mayor' },
  { clave: '3.2', sector: 'TERCIARIO', ramo: 'Comercio al Detal' },
  { clave: '3.3', sector: 'TERCIARIO', ramo: 'Servicios Personales y no Personales' },
  {
    clave: '3.4',
    sector: 'ACTIVIDAD NO BIEN ESPECIFICADA',
    ramo: 'Actividades no especificadas',
  },
];

const MAPA_RAMOS = new Map(RAMOS_ORDENANZA.map((r) => [r.clave, r]));

/**
 * Obtiene el Sector y Ramo oficial de la ordenanza municipal según el prefijo
 * numérico del código de actividad (ej. `3.2.09.01` -> TERCIARIO · Comercio al Detal).
 */
export function sectorYRamoOrdenanza(codigo: string): SectorRamoOrdenanza | null {
  const limpio = codigo.trim();
  const m = limpio.match(/^(\d+\.\d+)(?:\.|$)/);
  if (!m) return null;
  return MAPA_RAMOS.get(m[1]) ?? null;
}

function textoCelda(val: unknown): string {
  if (val == null) return '';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '';
  return String(val).replace(/[\t\r\n]+/g, ' ').trim();
}

function pareceEncabezado(fila: string[]): boolean {
  const c0 = (fila[0] ?? '').toLowerCase();
  const c1 = (fila[1] ?? '').toLowerCase();
  const c2 = (fila[2] ?? '').toLowerCase();
  return (
    /c[oó]d/.test(c0) &&
    (/descrip|actividad|ramo/.test(c1) || /al[ií]cuota|tasa|%/.test(c2))
  );
}

/**
 * Convierte la matriz leída de una hoja Excel/CSV (`[codigo, descripcion, alicuota, minimo]`)
 * en texto tabular compatible con `leerTablaPegada` del repositorio de clasificaciones.
 */
export function filasExcelAClasificador(matriz: unknown[][]): string {
  const limpias = matriz
    .map((row) => [
      textoCelda(row[0]),
      textoCelda(row[1]),
      textoCelda(row[2]),
      textoCelda(row[3]),
    ])
    .filter((row) => row.some((celda) => celda !== ''));

  if (limpias.length === 0) return '';
  const cuerpo = pareceEncabezado(limpias[0]) ? limpias.slice(1) : limpias;
  return cuerpo.map((row) => row.slice(0, 4).join('\t')).join('\n');
}
