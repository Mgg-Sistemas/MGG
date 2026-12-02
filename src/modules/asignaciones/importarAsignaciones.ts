const COLUMNAS = [
  'Empresa', 'Acta', 'Fecha', 'Cédula', 'Trabajador', 'Categoría', 'Descripción', 'Cantidad', 'Unidad',
  'Serial', 'Número de línea', 'Operador', 'Retornable', 'Entrega nombre', 'Entrega cédula', 'Entrega cargo', 'Observaciones',
] as const;
type Columna = typeof COLUMNAS[number];

export const plantillaAsignaciones = () => '\uFEFF' + COLUMNAS.join(';') + '\r\n';

const normalizar = (v: string) => v.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const documento = (v: string) => v.replace(/[^0-9]/g, '');
const tipoDe = (v: string) => {
  const k = normalizar(v).replace(/[_-]/g, ' ');
  if (['linea', 'linea telefonica', 'telefonia'].includes(k)) return 'linea';
  if (['equipo', 'equipo electronico', 'bien'].includes(k)) return 'equipo';
  if (['oficina', 'material de oficina', 'material oficina'].includes(k)) return 'oficina';
  if (['dotacion', 'uniforme', 'uniformes'].includes(k)) return 'dotacion';
  if (['epp', 'implementos de seguridad'].includes(k)) return 'epp';
  if (['herramienta', 'otro'].includes(k)) return k;
  return null;
};

function fechaIso(texto: string): string | null {
  const partes = texto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const iso = partes ? `${partes[3]}-${partes[2].padStart(2, '0')}-${partes[1].padStart(2, '0')}` : texto;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const fecha = new Date(iso + 'T12:00:00Z');
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === iso ? iso : null;
}

interface RegistroPersona { id: string; nombre: string; apellido?: string | null; cedula?: string | null; }
interface ItemHistorico {
  categoria: string; descripcion: string; cantidad: number; unidad: string; serial: string; numero_linea: string;
  operador: string; retornable: boolean;
}
export interface ActaHistorica {
  empresa_clave: string; numero: string; fecha: string; personal_id: string | null; trabajador: string; destinatario_grupo?: string;
  entrega_nombre: string; entrega_cedula: string; entrega_cargo: string; observaciones: string;
  items: ItemHistorico[];
}

export function revisarAsignaciones(
  tabla: readonly (readonly string[])[], empresa: string, personal: readonly RegistroPersona[], actasExistentes: readonly string[],
): { actas: ActaHistorica[]; problemas: string[] } {
  const nombres = COLUMNAS.map(normalizar);
  const indice = tabla.findIndex((f) => f.map(normalizar).includes('acta') && f.map(normalizar).includes('descripcion'));
  if (indice < 0) return { actas: [], problemas: ['El archivo necesita las columnas Acta y Descripción. Descarga la plantilla.'] };
  const encabezado = tabla[indice].map(normalizar);
  const pos = new Map(COLUMNAS.map((col, i) => [col, encabezado.indexOf(nombres[i])]));
  const grupos = new Map<string, ActaHistorica>();
  const problemas: string[] = [];

  for (const [i, fila] of tabla.slice(indice + 1).entries()) {
    if (!fila.some((c) => c.trim())) continue;
    const campo = (col: Columna) => (fila[pos.get(col) ?? -1] ?? '').trim();
    const numero = campo('Acta');
    const fecha = fechaIso(campo('Fecha'));
    const categoria = tipoDe(campo('Categoría'));
    const cantidad = Number(campo('Cantidad').replace(',', '.'));
    const cedula = documento(campo('Cédula'));
    const nombre = normalizar(campo('Trabajador'));
    const personas = cedula
      ? personal.filter((p) => documento(p.cedula ?? '') === cedula)
      : nombre ? personal.filter((p) => normalizar(`${p.nombre} ${p.apellido ?? ''}`) === nombre) : [];
    const filaNro = indice + i + 2;
    const linea = campo('Número de línea');
    const descripcion = campo('Descripción');
    const retorno = normalizar(campo('Retornable'));
    const corresponde = !campo('Empresa') || campo('Empresa').toUpperCase() === empresa;
    let error = '';
    if (!corresponde) error = 'La empresa de la fila difiere de la seleccionada.';
    else if (!/^\d{3,}-\d{4}$/.test(numero) || !fecha) error = 'Acta o fecha inválida.';
    else if (actasExistentes.includes(numero)) error = `El acta ${numero} ya existe en esta empresa.`;
    else if (personas.length !== 1) error = 'El trabajador debe coincidir con una sola ficha por cédula o nombre completo.';
    else if (!categoria || !descripcion || !Number.isFinite(cantidad) || cantidad <= 0) error = 'Revisa categoría, descripción y cantidad.';
    else if (categoria === 'linea' && !linea) error = 'Indica el número de línea.';
    else if (retorno && !['si', 'no', '1', '0'].includes(retorno)) error = 'Retornable debe ser Sí o No.';
    if (error || !fecha || !categoria) { problemas.push(`Fila ${filaNro}: ${error}`); continue; }

    const p = personas[0];
    const datos = { fecha, personal_id: p.id, entrega_nombre: campo('Entrega nombre'), entrega_cedula: campo('Entrega cédula'),
      entrega_cargo: campo('Entrega cargo'), observaciones: campo('Observaciones') };
    const grupo = grupos.get(numero) ?? { ...datos, empresa_clave: empresa, numero, trabajador: `${p.nombre} ${p.apellido ?? ''}`.trim(), items: [] };
    if (Object.entries(datos).some(([k, v]) => grupo[k as keyof typeof datos] !== v)) {
      problemas.push(`Fila ${filaNro}: los datos generales del acta ${numero} no coinciden con sus otras filas.`);
      continue;
    }
    const item = { categoria, descripcion, cantidad, unidad: campo('Unidad'), serial: campo('Serial'), numero_linea: linea,
      operador: campo('Operador'), retornable: retorno ? retorno === 'si' || retorno === '1' : !['dotacion', 'epp', 'oficina'].includes(categoria) };
    if (grupo.items.some((x) => JSON.stringify(x) === JSON.stringify(item))) {
      problemas.push(`Fila ${filaNro}: el renglón está repetido dentro del acta.`);
      continue;
    }
    grupo.items.push(item);
    grupos.set(numero, grupo);
  }
  if (!grupos.size && !problemas.length) problemas.push('No se encontraron filas para importar.');
  return { actas: [...grupos.values()], problemas };
}
