import { strFromU8, unzipSync } from 'fflate';
import type { Empresa } from '@/modules/administracion/admin.repository';
import { MAX_FOTOS_ACTA } from './actas';
import type { ActaHistorica } from './importarAsignaciones';

interface PersonaWord {
  id: string; nombre: string; apellido?: string | null; cedula?: string | null;
}

export const CATEGORIAS_WORD = { linea: 'Línea telefónica', equipo: 'Equipo', oficina: 'Material de oficina',
  dotacion: 'Dotación', epp: 'EPP', herramienta: 'Herramienta', otro: 'Otro' };
export type CategoriaWord = keyof typeof CATEGORIAS_WORD;

export interface ActaWord {
  categoria: CategoriaWord | '';
  empresaClave?: string;
  personaId?: string;
  destinatarioGrupo?: string;
  numero: string;
  fecha: string;
  empresaNombre: string;
  trabajador: string;
  cedula: string;
  entregaNombre: string;
  entregaCedula: string;
  entregaCargo: string;
  descripcion: string;
  cantidad: number;
  serial: string;
  linea: string;
  operador: string;
  retornable: boolean;
  observaciones: string;
}

const normalizar = (valor: string) => valor.normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const digitos = (valor: string) => valor.replace(/\D/g, '');
const meses = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');

function leerFecha(texto: string): string {
  const fecha = texto.match(/\b(\d{1,2})\s+de\s+([a-z]+)\s+del?\s+(\d{4})\b/i);
  const numerica = texto.match(/\b(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\/(\d{1,2})\/(\d{4}))\b/);
  const iso = fecha
    ? `${fecha[3]}-${String(meses.indexOf(fecha[2].toLowerCase()) + 1).padStart(2, '0')}-${fecha[1].padStart(2, '0')}`
    : numerica?.[1] ? numerica[0]
      : numerica ? `${numerica[6]}-${numerica[5].padStart(2, '0')}-${numerica[4].padStart(2, '0')}` : '';
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : '';
}

/** Lee los formatos narrativos y los campos identificados por su etiqueta. */
export function analizarTextoActaWord(parrafos: readonly string[]): ActaWord {
  const texto = parrafos.join('\n');
  const encabezado = parrafos.find((p) => /\basignaci[oó]n\s+(?:n[°ºo.]\s*)?\d{3,}-\d{4}\b/i.test(p)) ?? '';
  const numero = encabezado.match(/\b\d{3,}-\d{4}\b/)?.[0] ?? '';
  const entrega = texto.match(/quien\s+suscribe[,\s]+([^,\n]+),\s*(?:titular\s+de\s+la\s+)?c[eé]dula(?:\s+de\s+identidad)?\s*(?:n[°ºo.]\s*)?:?\s*([VEJPG][-\s]?[\d.]+)\s*,\s*(.*?)(?:\s+de\s+la\s+empresa\s+|\s+empresa\s+)(.+?)\s*[.,]?\s*(?:(?:le\s+)?hace\s+entrega|(?:hago|realizo)\s+entrega|identificad[ao]\s+con\s+el\s+rif)/is);
  const recibe = texto.match(/(?:hace|hago|realizo)\s+entrega\s+a\s*:?[ \t]*(?:la\s+ciudadana\s*:?|el\s+ciudadano\s*:?)?\s*([^,\n:]+),\s*(?:titular\s+de\s+la\s+)?c[eé]dula(?:\s+de\s+identidad)?\s*(?:n[°ºo.]\s*)?:?\s*([VEJPG][-\s]?[\d.]+)/i)
    ?? texto.match(/(?:hace|hago|realizo)\s+entrega\s+a\s*:?\s*([^,\n:(]+)\s*[(,]\s*C[.]?\s*I[.]?\s*:?\s*([VEJPG][-\s]?[\d.]+)\)?/i);
  const campo = (patron: string) => texto.match(new RegExp('(?:^|\\n)[ \\t]*(?:' + patron + ')[ ]*[:\\t][ \\t]*([^\\n]+)', 'i'))?.[1]?.trim() ?? '';
  const epigrafe = recibe ? texto.slice((recibe.index ?? 0) + recibe[0].length) : texto;
  const item = epigrafe.match(/(?:\(\s*(\d+)\s*\)|\b(\d+)\b)\s+([^.;\n]+?)(?=\s+(?:la|las|el|los)\s+cual(?:es)?\b|\s*[,;.]|\n|$)/i);
  const equipoTabular = campo('equipo');
  const descripcion = campo('descripci[oó]n(?: del equipo)?|equipo(?: entregado)?|bien(?: entregado)?|art[ií]culo|modelo') || (recibe ? item?.[3]?.trim() ?? '' : '');
  const categoria = /\bl[ií]neas?\s+(?:telef[oó]nic|digitel|movistar|movilnet)/i.test(descripcion) ? 'linea'
    : equipoTabular || /\b(?:equipo|celular|tel[eé]fono|smartphone|redmi|xiaomi|samsung|iphone|laptop|computadora|tablet)\b/i.test(descripcion) ? 'equipo' : '';
  const linea = [...epigrafe.matchAll(/\b(?:n[uú]mero\s+de\s+l[ií]nea|l[ií]nea)\s*:\s*(\+?\d[\d .()-]{5,}\d)/gi)];
  const nro = categoria === 'linea' ? epigrafe.match(/\bnro\.?\s*:\s*(\+?\d[\d .()-]{5,}\d)/i)?.[1] : '';
  const serial = [...new Set([...epigrafe.matchAll(/\b(?:n[uú]mero de serie|n[°º.]?\s*de\s*serie|serial)\s*[:\t]\s*([\da-z-]+)/gi)].map((m) => m[1]))];
  const imei = epigrafe.match(/\bimei(?:\s*1)?\s*[:\t]\s*(\d{14,16})\b/i)?.[1] ?? '';
  const operador = descripcion.match(/\b(Digitel|Movistar|Movilnet)\b/i)?.[0]?.toUpperCase() ?? '';
  const trabajador = recibe?.[1]?.trim() || campo('trabajador|destinatari[oa]|recibe|asignado a|nombre del trabajador');
  const cedula = recibe?.[2]?.trim() || campo('c[eé]dula(?: del trabajador| de identidad)?|c[.]?i[.]?');
  const grupo = !cedula && /^(personal|equipo|grupo|departamento|área|cuadrilla|turno)\s+de\b/i.test(trabajador) ? trabajador : undefined;
  const textoDevolucion = epigrafe.match(/(?:devoluci[oó]n|devolver)[^.\n]+/i)?.[0] ?? '';
  return {
    numero, fecha: leerFecha(texto), categoria, empresaNombre: entrega?.[4]?.trim().replace(/[.,]$/, '') || campo('empresa(?: emisora)?|raz[oó]n social'),
    trabajador, cedula, destinatarioGrupo: grupo,
    entregaNombre: entrega?.[1]?.trim() ?? '', entregaCedula: entrega?.[2]?.trim() ?? '',
    entregaCargo: entrega?.[3]?.trim() ?? '',
    descripcion, cantidad: Number(campo('cantidad') || (recibe && (item?.[1] ?? item?.[2])) || (descripcion && categoria === 'equipo' ? 1 : 0)),
    serial: serial.length === 1 ? serial[0] : imei,
    linea: linea.length === 1 ? linea[0][1].trim() : nro?.trim() ?? '',
    operador, retornable: Boolean(textoDevolucion), observaciones: [campo('nota'), textoDevolucion].filter(Boolean).join(' '),
  };
}

export function resolverActaWord(
  borrador: ActaWord, empresas: readonly Empresa[], personal: readonly PersonaWord[],
  actasExistentes: readonly { empresa_clave?: string | null; numero: string }[],
): { acta: ActaHistorica | null; problemas: string[]; empresa: Empresa | null; persona: PersonaWord | null } {
  const candidatas = empresas.filter((e) => borrador.empresaClave ? e.clave === borrador.empresaClave
    : Boolean(borrador.empresaNombre) && normalizar(e.nombre) === normalizar(borrador.empresaNombre));
  const empresa = candidatas.length === 1 ? candidatas[0] : null;
  const esGrupo = borrador.destinatarioGrupo !== undefined;
  const grupo = borrador.destinatarioGrupo?.trim();
  const ci = digitos(borrador.cedula);
  const nombre = normalizar(borrador.trabajador);
  const candidatasPersona = personal.filter((p) => borrador.personaId ? p.id === borrador.personaId
    : ci ? digitos(p.cedula ?? '') === ci : Boolean(nombre) && normalizar(`${p.nombre} ${p.apellido ?? ''}`) === nombre);
  const persona = !esGrupo && candidatasPersona.length === 1 ? candidatasPersona[0] : null;
  const problemas: string[] = [];
  if (!empresa?.activa) problemas.push('La empresa emisora debe coincidir con una empresa activa de Administración.');
  if (esGrupo) {
    if (!grupo || grupo.length > 120) problemas.push('Indica el nombre del grupo que recibe el bien (hasta 120 caracteres).');
  } else if (!persona) problemas.push('Selecciona la ficha de Personal del responsable que recibe el bien.');
  else if (persona && !borrador.personaId && nombre && normalizar(`${persona.nombre} ${persona.apellido ?? ''}`) !== normalizar(borrador.trabajador)) {
    problemas.push('El nombre del documento difiere del nombre de la ficha con esa cédula.');
  }
  if (!/^\d{3,}-\d{4}$/.test(borrador.numero) || !borrador.fecha || leerFecha(borrador.fecha) !== borrador.fecha) problemas.push('No se pudo identificar el número o la fecha del acta.');
  if (!borrador.categoria || !borrador.descripcion.trim() || !Number.isSafeInteger(borrador.cantidad) || borrador.cantidad <= 0) {
    problemas.push('Completa la categoría, la descripción y la cantidad de lo entregado.');
  }
  if (borrador.categoria === 'linea' && !borrador.linea.trim()) problemas.push('Indica el número de línea.');
  if (empresa && actasExistentes.some((a) => a.empresa_clave === empresa.clave && a.numero === borrador.numero)) {
    problemas.push(`El acta ${borrador.numero} ya existe en esta empresa.`);
  }
  if (problemas.length || !empresa || (!persona && !grupo)) return { acta: null, problemas, empresa, persona };
  return {
    empresa, persona, problemas,
    acta: {
      empresa_clave: empresa.clave, numero: borrador.numero, fecha: borrador.fecha,
      personal_id: persona?.id ?? null, trabajador: grupo || [persona?.nombre, persona?.apellido].filter(Boolean).join(' '),
      ...(grupo ? { destinatario_grupo: grupo } : {}),
      entrega_nombre: borrador.entregaNombre, entrega_cedula: borrador.entregaCedula, entrega_cargo: borrador.entregaCargo,
      observaciones: borrador.observaciones,
      items: [{
        categoria: borrador.categoria, descripcion: borrador.descripcion.trim(), cantidad: borrador.cantidad,
        unidad: 'UND', serial: borrador.serial, numero_linea: borrador.linea,
        operador: borrador.operador, retornable: borrador.retornable,
      }],
    },
  };
}

const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

function xml(data: Uint8Array | undefined): Document {
  if (!data) throw new Error('Falta el contenido del documento Word.');
  const texto = strFromU8(data);
  if (/<!DOCTYPE|<!ENTITY/i.test(texto)) throw new Error('El Word contiene una declaración XML incompatible.');
  const doc = new DOMParser().parseFromString(texto, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('El contenido del Word no se pudo leer.');
  return doc;
}

export async function leerActaWord(file: File): Promise<{ borrador: ActaWord; anexos: File[]; texto: string }> {
  let total = 0;
  const fs = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (entrada) => {
    const ruta = entrada.name;
    if (ruta !== 'word/document.xml' && ruta !== 'word/_rels/document.xml.rels' && !/^word\/media\/[^/]+$/.test(ruta)) return false;
    total += entrada.originalSize;
    if (entrada.originalSize > 10 * 1024 * 1024 || total > 40 * 1024 * 1024) throw new Error('El contenido del Word excede el tamaño permitido.');
    return true;
  } });
  const doc = xml(fs['word/document.xml']);
  const cuerpo = doc.getElementsByTagNameNS('*', 'body')[0];
  if (!cuerpo) throw new Error('No se encontró el cuerpo del acta.');
  const parrafos = Array.from(cuerpo.getElementsByTagNameNS('*', 'p'));
  const texto = parrafos.map((p) => Array.from(p.getElementsByTagNameNS('*', 't')).map((t) => t.textContent ?? '').join('').trim());
  const inicio = texto.findIndex((p) => /\banexos?\s+fotograficos?\b/.test(normalizar(p)));
  const ids = new Set<string>();
  if (inicio >= 0) for (const p of parrafos.slice(inicio)) {
    for (const b of Array.from(p.getElementsByTagNameNS('*', 'blip'))) {
      const id = b.getAttributeNS(NS_REL, 'embed');
      if (id) ids.add(id);
      else if (b.getAttributeNS(NS_REL, 'link')) throw new Error('El anexo debe contener imágenes incrustadas en Word.');
    }
    for (const b of Array.from(p.getElementsByTagNameNS('*', 'imagedata'))) {
      const id = b.getAttributeNS(NS_REL, 'id');
      if (id) ids.add(id);
    }
  }
  if (ids.size > MAX_FOTOS_ACTA) throw new Error(`El acta admite hasta ${MAX_FOTOS_ACTA} fotos en el anexo.`);
  const anexos: File[] = [];
  if (ids.size) {
    const rels = Array.from(xml(fs['word/_rels/document.xml.rels']).getElementsByTagNameNS('*', 'Relationship'));
    for (const id of ids) {
      const rel = rels.find((r) => r.getAttribute('Id') === id);
      const target = rel?.getAttribute('Target') ?? '';
      if (rel?.getAttribute('TargetMode') === 'External' || !/^media\/[\w.-]+$/.test(target)) {
        throw new Error('El anexo debe contener imágenes incrustadas en Word.');
      }
      const type = MIME[target.split('.').pop()?.toLowerCase() ?? ''];
      const data = fs['word/' + target];
      if (!type || !data?.length) throw new Error('El anexo contiene una imagen incompatible o faltante.');
      anexos.push(new File([new Uint8Array(data).buffer], `Anexo-${anexos.length + 1}.${target.split('.').pop()}`, { type }));
    }
  }
  const filasPorTabla = new Map<Element, Map<Element, Map<Element, string[]>>>();
  const hasta = inicio < 0 ? parrafos.length : inicio;
  for (const [i, p] of parrafos.slice(0, hasta).entries()) {
    const celda = p.parentElement;
    const fila = celda?.parentElement;
    const tabla = fila?.parentElement;
    if (celda?.localName !== 'tc' || fila?.localName !== 'tr' || tabla?.localName !== 'tbl' || !texto[i]) continue;
    if (!filasPorTabla.has(tabla)) filasPorTabla.set(tabla, new Map());
    const filas = filasPorTabla.get(tabla)!;
    if (!filas.has(fila)) filas.set(fila, new Map());
    const celdas = filas.get(fila)!;
    celdas.set(celda, [...(celdas.get(celda) ?? []), texto[i]]);
  }
  const pares = [...filasPorTabla.values()].flatMap((filas) => {
    const datos = [...filas.values()].map((fila) => [...fila.values()].map((celda) => celda.join(' ')));
    const etiquetas = datos.findIndex((fila) => ['marca', 'modelo', 'serial'].every((campo) => fila.map(normalizar).includes(campo)));
    if (etiquetas >= 0) {
      const cabecera = datos[etiquetas].map(normalizar);
      const registros = datos.slice(etiquetas + 1).filter((fila) => fila.length === cabecera.length);
      if (registros.length !== 1) return [];
      const campo = (etiqueta: string) => registros[0][cabecera.indexOf(etiqueta)] ?? '';
      return [
        'Equipo: ' + [campo('marca'), campo('modelo')].filter(Boolean).join(' '),
        'Serial: ' + campo('serial'),
        'Asignado a: ' + campo('asignado a'),
        'Cantidad: ' + (campo('cantidad') || '1'),
      ];
    }
    return datos.filter((fila) => fila.length === 2).map(([etiqueta, valor]) => etiqueta.replace(/:$/, '') + ': ' + valor);
  });
  const antesDelAnexo = texto.slice(0, hasta);
  return { borrador: analizarTextoActaWord([...antesDelAnexo, ...pares]), anexos, texto: antesDelAnexo.filter(Boolean).join('\n') };
}
