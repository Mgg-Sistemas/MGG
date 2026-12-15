/* ============================================================
   RRHH · Organigrama de Departamentos
   Modelo, construcción automática desde la nómina (con Jesús Lozada
   como Director General), sincronización y utilidades de jerarquía.
   ============================================================ */
import type { Personal } from '@/shared/lib/types';

export type NivelOrganigrama = 'direccion' | 'gerencia' | 'departamento' | 'subarea';
export type EstiloOrganigrama = 'jerarquico' | 'escalar';
export type ColorNodoOrganigrama = 'amber' | 'blue' | 'emerald' | 'purple' | 'rose' | 'slate';

export interface IntegranteOrganigrama {
  id: string;
  personalId?: string | null;
  nombre: string;
  cargo: string;
}

export interface NodoOrganigrama {
  id: string;
  parentId: string | null;
  nivel: NivelOrganigrama;
  departamento: string;
  tituloCargo: string;
  responsable: string;
  responsablePersonalId?: string | null;
  color: ColorNodoOrganigrama;
  orden: number;
  integrantes: IntegranteOrganigrama[];
  nota?: string | null;
}

export interface RegistroCambioOrganigrama {
  id: string;
  fecha: string;
  usuario: string;
  correo?: string | null;
  resumen: string;
}

export interface OrganigramaData {
  version: 1;
  empresa: string;
  estiloPreferido: EstiloOrganigrama;
  nodos: NodoOrganigrama[];
  historial: RegistroCambioOrganigrama[];
  updatedAt: string | null;
  updatedBy: string | null;
  updatedByName: string | null;
}

export const ROOT_DIRECTOR_ID = 'dir-general';

const COLORES_CICLO: ColorNodoOrganigrama[] = ['blue', 'emerald', 'purple', 'rose', 'slate'];

const norm = (s: string | null | undefined): string =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

export function nombreCompletoPersonal(p: Pick<Personal, 'nombre' | 'apellido'>): string {
  return `${p.nombre ?? ''} ${p.apellido ?? ''}`.replace(/\s+/g, ' ').trim();
}

export function esJesusLozada(p: Pick<Personal, 'nombre' | 'apellido'>): boolean {
  const n = norm(nombreCompletoPersonal(p));
  return n.includes('JESUS') && n.includes('LOZADA');
}

function rangoJefatura(cargo: string | null | undefined): number {
  const c = norm(cargo);
  if (!c) return 0;
  if (/\bDIRECTOR(A)?\b/.test(c)) return 6;
  if (/\bGERENTE\b/.test(c)) return 5;
  if (/\bJEFE\b|\bJEFA\b/.test(c)) return 4;
  if (/\bCOORDINADOR(A)?\b/.test(c)) return 3;
  if (/\bSUPERVISOR(A)?\b/.test(c)) return 2;
  if (/\bENCARGAD[OA]\b|\bLIDER\b/.test(c)) return 1;
  return 0;
}

function crearId(prefijo: string): string {
  return `${prefijo}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36).slice(-4)}`;
}

/**
 * Construye el organigrama inicial a partir del personal activo en nómina,
 * colocando siempre a Jesús Lozada como Director General en la raíz.
 */
export function construirOrganigramaDesdeNomina(
  empresa: string,
  personal: Personal[],
  departamentosCatalogo: string[] = [],
): OrganigramaData {
  const activos = personal.filter((p) => p.activo !== false);
  const jesus = activos.find(esJesusLozada) ?? null;

  const root: NodoOrganigrama = {
    id: ROOT_DIRECTOR_ID,
    parentId: null,
    nivel: 'direccion',
    departamento: 'DIRECCIÓN GENERAL',
    tituloCargo: 'DIRECTOR GENERAL',
    responsable: jesus ? nombreCompletoPersonal(jesus).toUpperCase() : 'JESÚS LOZADA',
    responsablePersonalId: jesus?.id ?? null,
    color: 'amber',
    orden: 0,
    integrantes: [],
    nota: 'Máxima autoridad ejecutiva',
  };

  // Agrupar personal activo (excluyendo al Director General raíz) por departamento
  const porDepto = new Map<string, Personal[]>();
  for (const p of activos) {
    if (jesus && p.id === jesus.id) continue;
    const dep = (p.departamento ?? '').replace(/\s+/g, ' ').trim().toUpperCase() || 'GENERAL / SIN DEPARTAMENTO';
    const lista = porDepto.get(dep) ?? [];
    lista.push(p);
    porDepto.set(dep, lista);
  }

  // Incluir departamentos del catálogo que no tengan aún personas asignadas solo si no hay ninguno
  // o si coinciden explícitamente; si ya hay nómina, mantenemos los de la nómina + catálogo no vacío
  for (const d of departamentosCatalogo) {
    const dep = d.replace(/\s+/g, ' ').trim().toUpperCase();
    if (dep && dep !== 'DIRECCION GENERAL' && dep !== 'DIRECCIÓN GENERAL' && !porDepto.has(dep)) {
      porDepto.set(dep, []);
    }
  }

  const deptosOrdenados = [...porDepto.keys()].sort((a, b) => {
    // Poner 'GENERAL / SIN DEPARTAMENTO' al final
    if (a.startsWith('GENERAL /')) return 1;
    if (b.startsWith('GENERAL /')) return -1;
    return a.localeCompare(b, 'es-VE');
  });

  const nodosDeptos: NodoOrganigrama[] = deptosOrdenados.map((dep, idx) => {
    const miembros = [...(porDepto.get(dep) ?? [])].sort((a, b) => {
      const rDiff = rangoJefatura(b.cargo) - rangoJefatura(a.cargo);
      if (rDiff !== 0) return rDiff;
      return nombreCompletoPersonal(a).localeCompare(nombreCompletoPersonal(b), 'es-VE');
    });

    const posibleJefe = miembros.length > 0 && rangoJefatura(miembros[0].cargo) > 0 ? miembros[0] : null;
    const resto = posibleJefe ? miembros.slice(1) : miembros;

    return {
      id: `dep-${idx + 1}-${norm(dep).replace(/[^A-Z0-9]+/g, '-').slice(0, 20) || 'area'}`,
      parentId: ROOT_DIRECTOR_ID,
      nivel: 'departamento',
      departamento: dep,
      tituloCargo: posibleJefe?.cargo?.trim().toUpperCase() || `RESPONSABLE DE ${dep}`,
      responsable: posibleJefe ? nombreCompletoPersonal(posibleJefe).toUpperCase() : 'POR ASIGNAR',
      responsablePersonalId: posibleJefe?.id ?? null,
      color: COLORES_CICLO[idx % COLORES_CICLO.length],
      orden: idx,
      integrantes: resto.map((m) => ({
        id: `int-${m.id}`,
        personalId: m.id,
        nombre: nombreCompletoPersonal(m).toUpperCase(),
        cargo: (m.cargo ?? '').trim().toUpperCase() || 'COLABORADOR',
      })),
      nota: null,
    };
  });

  return {
    version: 1,
    empresa,
    estiloPreferido: 'jerarquico',
    nodos: [root, ...nodosDeptos],
    historial: [],
    updatedAt: null,
    updatedBy: null,
    updatedByName: null,
  };
}

/**
 * Sincroniza un organigrama existente con la nómina activa:
 * mantiene la estructura y ediciones manuales, y agrega departamentos o
 * colaboradores activos nuevos que aún no figuren en ningún nodo.
 */
export function sincronizarOrganigramaConNomina(
  actual: OrganigramaData,
  personal: Personal[],
  departamentosCatalogo: string[] = [],
): { data: OrganigramaData; agregados: number } {
  const activos = personal.filter((p) => p.activo !== false);
  const presentesIds = new Set<string>();
  const presentesNombres = new Set<string>();

  for (const n of actual.nodos) {
    if (n.responsablePersonalId) presentesIds.add(n.responsablePersonalId);
    if (n.responsable) presentesNombres.add(norm(n.responsable));
    for (const i of n.integrantes) {
      if (i.personalId) presentesIds.add(i.personalId);
      if (i.nombre) presentesNombres.add(norm(i.nombre));
    }
  }

  const nodos = actual.nodos.map((n) => ({
    ...n,
    integrantes: [...n.integrantes],
  }));

  const rootId = nodos.find((n) => n.parentId === null)?.id ?? nodos[0]?.id ?? ROOT_DIRECTOR_ID;
  let agregados = 0;

  const buscarNodoDepto = (depNorm: string) =>
    nodos.find((n) => norm(n.departamento) === depNorm);

  for (const p of activos) {
    const nombre = nombreCompletoPersonal(p);
    if (presentesIds.has(p.id) || presentesNombres.has(norm(nombre))) continue;
    if (esJesusLozada(p)) continue;

    const dep = (p.departamento ?? '').replace(/\s+/g, ' ').trim().toUpperCase() || 'GENERAL / SIN DEPARTAMENTO';
    let nodo = buscarNodoDepto(norm(dep));
    if (!nodo) {
      nodo = {
        id: crearId('dep'),
        parentId: rootId,
        nivel: 'departamento',
        departamento: dep,
        tituloCargo: `RESPONSABLE DE ${dep}`,
        responsable: 'POR ASIGNAR',
        responsablePersonalId: null,
        color: COLORES_CICLO[nodos.length % COLORES_CICLO.length],
        orden: nodos.length,
        integrantes: [],
        nota: null,
      };
      nodos.push(nodo);
    }

    if (rangoJefatura(p.cargo) > 0 && (nodo.responsable === 'POR ASIGNAR' || !nodo.responsable)) {
      nodo.responsable = nombre.toUpperCase();
      nodo.responsablePersonalId = p.id;
      nodo.tituloCargo = (p.cargo ?? '').trim().toUpperCase() || nodo.tituloCargo;
    } else {
      nodo.integrantes.push({
        id: `int-${p.id}`,
        personalId: p.id,
        nombre: nombre.toUpperCase(),
        cargo: (p.cargo ?? '').trim().toUpperCase() || 'COLABORADOR',
      });
    }
    presentesIds.add(p.id);
    presentesNombres.add(norm(nombre));
    agregados++;
  }

  for (const d of departamentosCatalogo) {
    const dep = d.replace(/\s+/g, ' ').trim().toUpperCase();
    if (!dep || dep === 'DIRECCION GENERAL' || dep === 'DIRECCIÓN GENERAL') continue;
    if (!buscarNodoDepto(norm(dep))) {
      nodos.push({
        id: crearId('dep'),
        parentId: rootId,
        nivel: 'departamento',
        departamento: dep,
        tituloCargo: `RESPONSABLE DE ${dep}`,
        responsable: 'POR ASIGNAR',
        responsablePersonalId: null,
        color: COLORES_CICLO[nodos.length % COLORES_CICLO.length],
        orden: nodos.length,
        integrantes: [],
        nota: null,
      });
      agregados++;
    }
  }

  return {
    data: { ...actual, nodos },
    agregados,
  };
}

export function hijosDe(nodos: NodoOrganigrama[], parentId: string | null): NodoOrganigrama[] {
  return nodos
    .filter((n) => n.parentId === parentId)
    .sort((a, b) => a.orden - b.orden || a.departamento.localeCompare(b.departamento, 'es-VE'));
}

export function esDescendiente(
  nodos: NodoOrganigrama[],
  posibleDescendienteId: string,
  ancestroId: string,
): boolean {
  let curr: string | null = posibleDescendienteId;
  const visitados = new Set<string>();
  while (curr) {
    if (curr === ancestroId) return true;
    if (visitados.has(curr)) return false;
    visitados.add(curr);
    const nodo = nodos.find((n) => n.id === curr);
    curr = nodo?.parentId ?? null;
  }
  return false;
}

export function moverNodoOrden(
  nodos: NodoOrganigrama[],
  id: string,
  direccion: -1 | 1,
): NodoOrganigrama[] {
  const target = nodos.find((n) => n.id === id);
  if (!target) return nodos;
  const hermanos = hijosDe(nodos, target.parentId);
  const idx = hermanos.findIndex((h) => h.id === id);
  const nuevoIdx = idx + direccion;
  if (idx < 0 || nuevoIdx < 0 || nuevoIdx >= hermanos.length) return nodos;

  const reordenados = [...hermanos];
  const [movido] = reordenados.splice(idx, 1);
  reordenados.splice(nuevoIdx, 0, movido);

  const ordenMap = new Map<string, number>();
  reordenados.forEach((h, i) => ordenMap.set(h.id, i));

  return nodos.map((n) => (ordenMap.has(n.id) ? { ...n, orden: ordenMap.get(n.id)! } : n));
}

export function eliminarNodoYSubarbol(nodos: NodoOrganigrama[], id: string): NodoOrganigrama[] {
  const aBorrar = new Set<string>([id]);
  let cambio = true;
  while (cambio) {
    cambio = false;
    for (const n of nodos) {
      if (n.parentId && aBorrar.has(n.parentId) && !aBorrar.has(n.id)) {
        aBorrar.add(n.id);
        cambio = true;
      }
    }
  }
  return nodos.filter((n) => !aBorrar.has(n.id));
}

export function contarIntegrantesOrganigrama(nodos: NodoOrganigrama[]): number {
  const personas = new Set<string>();
  for (const n of nodos) {
    if (n.responsable && n.responsable !== 'POR ASIGNAR') {
      personas.add(n.responsablePersonalId || norm(n.responsable));
    }
    for (const i of n.integrantes) {
      personas.add(i.personalId || norm(i.nombre));
    }
  }
  return personas.size;
}

export function resumirCambioOrganigrama(nodos: NodoOrganigrama[], nota?: string): string {
  const totalAreas = nodos.length;
  const totalPersonas = contarIntegrantesOrganigrama(nodos);
  const base = `${totalAreas} áreas · ${totalPersonas} colaboradores`;
  const limpia = (nota ?? '').trim();
  return limpia ? `${limpia} (${base})` : `Actualización del organigrama (${base})`;
}

export interface RutaJerarquiaResultado {
  activo: boolean;
  nodoSeleccionado: NodoOrganigrama | null;
  cadenaIds: Set<string>;
  ancestrosIds: Set<string>;
  descendientesIds: Set<string>;
  breadcrumb: NodoOrganigrama[];
}

/**
 * Calcula la ruta completa de jerarquía de un nodo seleccionado:
 * - ancestros desde la raíz hasta el nodo
 * - el propio nodo
 * - todos sus descendientes (sub-áreas / equipos)
 */
export function rutaJerarquiaNodo(
  nodos: NodoOrganigrama[],
  nodoId: string | null,
): RutaJerarquiaResultado {
  const vacio: RutaJerarquiaResultado = {
    activo: false,
    nodoSeleccionado: null,
    cadenaIds: new Set<string>(),
    ancestrosIds: new Set<string>(),
    descendientesIds: new Set<string>(),
    breadcrumb: [],
  };
  if (!nodoId) return vacio;

  const porId = new Map(nodos.map((n) => [n.id, n]));
  const objetivo = porId.get(nodoId);
  if (!objetivo) return vacio;

  const breadcrumb: NodoOrganigrama[] = [];
  const ancestrosIds = new Set<string>();
  const visitadosArriba = new Set<string>();
  let curr: NodoOrganigrama | undefined = objetivo;
  while (curr && !visitadosArriba.has(curr.id)) {
    visitadosArriba.add(curr.id);
    breadcrumb.unshift(curr);
    if (curr.id !== objetivo.id) ancestrosIds.add(curr.id);
    curr = curr.parentId ? porId.get(curr.parentId) : undefined;
  }

  const descendientesIds = new Set<string>();
  const cola = [objetivo.id];
  const visitadosAbajo = new Set<string>([objetivo.id]);
  while (cola.length > 0) {
    const id = cola.shift()!;
    for (const hijo of hijosDe(nodos, id)) {
      if (!visitadosAbajo.has(hijo.id)) {
        visitadosAbajo.add(hijo.id);
        descendientesIds.add(hijo.id);
        cola.push(hijo.id);
      }
    }
  }

  const cadenaIds = new Set<string>([objetivo.id, ...ancestrosIds, ...descendientesIds]);
  return {
    activo: true,
    nodoSeleccionado: objetivo,
    cadenaIds,
    ancestrosIds,
    descendientesIds,
    breadcrumb,
  };
}

export interface SubareaComparacion {
  nodo: NodoOrganigrama;
  profundidad: number;
  totalPersonas: number;
}

export interface EstructuraComparacionDepartamento {
  nodo: NodoOrganigrama;
  ruta: NodoOrganigrama[];
  subareas: SubareaComparacion[];
  totalNodos: number;
  totalColaboradores: number;
  nivelesProfundidad: number;
  cargosResumen: Array<{ cargo: string; cantidad: number }>;
}

/**
 * Construye el resumen estructural de un departamento/nodo para compararlo
 * lado a lado con otros departamentos (jerarquía, liderazgo, sub-áreas, cargos y nómina).
 */
export function estructuraComparacionDepartamento(
  nodos: NodoOrganigrama[],
  nodoId: string,
): EstructuraComparacionDepartamento | null {
  const rutaRes = rutaJerarquiaNodo(nodos, nodoId);
  if (!rutaRes.activo || !rutaRes.nodoSeleccionado) return null;

  const objetivo = rutaRes.nodoSeleccionado;
  const subareas: SubareaComparacion[] = [];
  let maxProfundidad = 0;

  const personasUnicas = new Set<string>();
  const conteoCargos = new Map<string, number>();

  const registrarPersonasNodo = (n: NodoOrganigrama) => {
    let count = 0;
    if (n.responsable && n.responsable !== 'POR ASIGNAR') {
      personasUnicas.add(n.responsablePersonalId || norm(n.responsable));
      const cargoLider = (n.tituloCargo || 'RESPONSABLE').trim().toUpperCase();
      conteoCargos.set(cargoLider, (conteoCargos.get(cargoLider) ?? 0) + 1);
      count++;
    }
    for (const i of n.integrantes) {
      personasUnicas.add(i.personalId || norm(i.nombre));
      const cargoColab = (i.cargo || 'COLABORADOR').trim().toUpperCase();
      conteoCargos.set(cargoColab, (conteoCargos.get(cargoColab) ?? 0) + 1);
      count++;
    }
    return count;
  };

  registrarPersonasNodo(objetivo);

  const recorrer = (parentId: string, profundidad: number, visitados: Set<string>) => {
    for (const hijo of hijosDe(nodos, parentId)) {
      if (visitados.has(hijo.id)) continue;
      visitados.add(hijo.id);
      if (profundidad > maxProfundidad) maxProfundidad = profundidad;
      const totalPersonas = registrarPersonasNodo(hijo);
      subareas.push({ nodo: hijo, profundidad, totalPersonas });
      recorrer(hijo.id, profundidad + 1, visitados);
    }
  };
  recorrer(objetivo.id, 1, new Set<string>([objetivo.id]));

  const cargosResumen = [...conteoCargos.entries()]
    .map(([cargo, cantidad]) => ({ cargo, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad || a.cargo.localeCompare(b.cargo, 'es-VE'));

  return {
    nodo: objetivo,
    ruta: rutaRes.breadcrumb,
    subareas,
    totalNodos: 1 + subareas.length,
    totalColaboradores: personasUnicas.size,
    nivelesProfundidad: 1 + maxProfundidad,
    cargosResumen,
  };
}
