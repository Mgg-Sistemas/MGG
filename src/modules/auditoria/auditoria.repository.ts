/* ============================================================
   Golden Touch · Auditoría de usuarios (solo admin)
   Registro central de acciones (auditoria_eventos, poblado por triggers en la BD):
   quién hizo qué, cuándo, en qué módulo y con qué cambio (old→new). Se combina con
   las sesiones (tiempo de conexión, de sesiones_usuario) para un panel muy visual.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';

export interface AuditoriaEvento {
  id: number;
  at: string;
  user_id: string | null;
  email: string | null;
  nombre: string | null;
  tabla: string;
  accion: 'insert' | 'update' | 'delete';
  entidad_id: string | null;
  etiqueta: string | null;
  cambios: Record<string, [unknown, unknown]> | null;   // update: col → [viejo, nuevo]
  datos?: Record<string, unknown> | null;               // insert/delete: fila (no la trae `listEventos`)
}

/** tabla → módulo legible + ícono, para agrupar y mostrar. */
export const MODULO_TABLA: Record<string, { modulo: string; icono: string }> = {
  solicitudes_salida:           { modulo: 'Salidas / Traslados', icono: '📦' },
  ordenes:                      { modulo: 'Pedidos / Compras',   icono: '🛒' },
  compras_directas:             { modulo: 'Compra directa',      icono: '🧾' },
  servicios_directos:           { modulo: 'Servicio directo',    icono: '🔧' },
  movimientos_caja:             { modulo: 'Tesorería',           icono: '💵' },
  cuentas_por_pagar:            { modulo: 'Tesorería · CxP',     icono: '💳' },
  cuentas_por_cobrar:           { modulo: 'Tesorería · CxC',     icono: '💰' },
  acopio_caja_movimientos:      { modulo: 'Caja Peramanal',      icono: '🏭' },
  acopio_martillos_movimientos: { modulo: 'Martillos (Acopio)',  icono: '🔨' },
  cocina_movimientos:           { modulo: 'Cocina',              icono: '🍽' },
  productos:                    { modulo: 'Inventario',          icono: '📦' },
  recepciones_cierres:          { modulo: 'Recepciones',         icono: '⚖' },
  nomina_renglones:             { modulo: 'RRHH / Nómina',       icono: '👛' },
  nomina_periodos:              { modulo: 'RRHH / Nómina',       icono: '📋' },
  combustible_tanque_movimientos:{ modulo: 'Combustible',        icono: '⛽' },
  maquinaria_equipos:           { modulo: 'Maquinaria',          icono: '🚜' },
  maquinaria_mantenimientos:    { modulo: 'Maquinaria · Bitácora', icono: '🔧' },
  usuarios:                     { modulo: 'Usuarios',            icono: '👥' },
  roles_permisos:               { modulo: 'Roles y permisos',    icono: '🔐' },
  cajas:                        { modulo: 'Cajas',               icono: '🏦' },
  // 10/11/2026: el gráfico «Acciones por módulo» mostraba el nombre crudo de la tabla.
  maquinaria_documentos:        { modulo: 'Maquinaria', icono: '🚜' },
  maquinaria_estado_eventos:    { modulo: 'Maquinaria', icono: '🚜' },
  maquinaria_lavados:           { modulo: 'Maquinaria', icono: '🚜' },
  maquinaria_lecturas:          { modulo: 'Maquinaria', icono: '🚜' },
  maquinaria_ordenes_servicio:  { modulo: 'Maquinaria · Bitácora', icono: '🔧' },
  maquinaria_os_fotos:          { modulo: 'Maquinaria · Bitácora', icono: '🔧' },
  maquinaria_repuestos_equipo:  { modulo: 'Maquinaria', icono: '🚜' },
  deposito_mina_salidas:        { modulo: 'Depósito Mina', icono: '⛏' },
  solicitudes_revision_almacen: { modulo: 'Revisión de Almacén', icono: '🔎' },
  producto_presentaciones:      { modulo: 'Inventario', icono: '📦' },
  delivery_pedidos:             { modulo: 'Delivery', icono: '🛵' },
  delivery_pedidos_v1:          { modulo: 'Delivery', icono: '🛵' },
  delivery_rechazos:            { modulo: 'Delivery', icono: '🛵' },
  cocina_categorias:            { modulo: 'Cocina', icono: '🍽' },
  choferes_clasificaciones_viaje:{ modulo: 'Choferes', icono: '🚛' },
  choferes_conductores:         { modulo: 'Choferes', icono: '🚛' },
  choferes_descansos_config:    { modulo: 'Choferes', icono: '🚛' },
  choferes_documentos:          { modulo: 'Choferes', icono: '🚛' },
  choferes_guias:               { modulo: 'Choferes', icono: '🚛' },
  choferes_pagos:               { modulo: 'Choferes', icono: '🚛' },
  choferes_viajes:              { modulo: 'Choferes', icono: '🚛' },
  choferes_viaticos:            { modulo: 'Choferes', icono: '🚛' },
  rrhh_empresas:                { modulo: 'RRHH', icono: '👥' },
  rrhh_tabulador:               { modulo: 'RRHH', icono: '👥' },
  rrhh_transferencias_empresa:  { modulo: 'RRHH', icono: '👥' },
  ventas:                       { modulo: 'Ventas', icono: '🧾' },
  ventas_recibidos:             { modulo: 'Ventas', icono: '🧾' },
  ventas_renglones:             { modulo: 'Ventas', icono: '🧾' },
  geodesta_informes:            { modulo: 'Geodesta', icono: '🗺' },
  geodesta_planificacion:       { modulo: 'Geodesta', icono: '🗺' },
  documentos_empresa:           { modulo: 'Administración', icono: '🗂' },
  envios_documentacion:         { modulo: 'Administración', icono: '🗂' },
  destinatarios_envio:          { modulo: 'Administración', icono: '🗂' },
  actividades_economicas:       { modulo: 'Administración', icono: '🗂' },
  asignaciones_actas:           { modulo: 'Asignaciones', icono: '📝' },
  asignaciones_firmantes:       { modulo: 'Asignaciones', icono: '📝' },
  minutas:                      { modulo: 'Minutas', icono: '🗒' },
  sistema_interruptores:        { modulo: 'Configuración', icono: '⚙' },
  usuarios_nombres_historial:   { modulo: 'Usuarios', icono: '👥' },
  vehiculos_catalogo:           { modulo: 'Vehículos', icono: '🚗' },
  transferencias_material_inter:{ modulo: 'Inventario · MGG', icono: '🌐' },
};

/** Tablas nuevas sin nombre propio: se agrupan por su prefijo (si no, la tabla legible). */
const MODULO_PREFIJO: Array<[string, { modulo: string; icono: string }]> = [
  ['retencion', { modulo: 'Retenciones', icono: '🧾' }],
  ['maquinaria_', { modulo: 'Maquinaria', icono: '🚜' }],
  ['choferes_', { modulo: 'Choferes', icono: '🚛' }],
  ['delivery_', { modulo: 'Delivery', icono: '🛵' }],
  ['rrhh_', { modulo: 'RRHH', icono: '👥' }],
  ['nomina_', { modulo: 'RRHH / Nómina', icono: '👛' }],
  ['ventas', { modulo: 'Ventas', icono: '🧾' }],
  ['cocina_', { modulo: 'Cocina', icono: '🍽' }],
  ['combustible_', { modulo: 'Combustible', icono: '⛽' }],
  ['acopio_', { modulo: 'Caja Peramanal', icono: '🏭' }],
  ['geodesta_', { modulo: 'Geodesta', icono: '🗺' }],
];

export function moduloDe(tabla: string): { modulo: string; icono: string } {
  const fijo = MODULO_TABLA[tabla];
  if (fijo) return fijo;
  const pref = MODULO_PREFIJO.find(([p]) => tabla.startsWith(p));
  if (pref) return pref[1];
  const legible = tabla.replace(/_/g, ' ').trim();
  return { modulo: legible ? legible[0].toUpperCase() + legible.slice(1) : tabla, icono: '•' };
}

const ACCION_LABEL: Record<AuditoriaEvento['accion'], string> = {
  insert: 'Creó', update: 'Editó', delete: 'Eliminó',
};

/** Nombre de campo legible (los más comunes). */
const CAMPO_LABEL: Record<string, string> = {
  estado: 'estado', monto: 'monto', saldo: 'saldo', stock: 'stock', precio: 'precio',
  cantidad: 'cantidad', platos: 'platos', kg: 'Kg', litros: 'litros', gastos: 'gasto',
  nominas: 'nómina', tipo: 'tipo', nombre: 'nombre', role: 'rol', motivo: 'motivo',
  pagada_at: 'fecha de pago', costo_promedio: 'costo (PMP)', tasa_usd_litro: 'tasa $/L',
  comision_usd: 'comisión ($)', comision_monto: 'comisión', comision_moneda: 'moneda de comisión',
  factura_nombre: 'factura adjunta', retencion_pagada: 'retención pagada',
  retencion_pagada_en: 'fecha pago retención', pagada_por: 'pagada por',
  tasa_usada: 'tasa BCV', moneda_pago: 'moneda de pago', metodo_pago: 'método de pago',
  numero_comprobante: 'N° comprobante', observaciones: 'observaciones', descripcion: 'descripción',
};
const campoLabel = (k: string) => CAMPO_LABEL[k] ?? k.replace(/_/g, ' ');

const ESTADO_LEGIBLE: Record<string, string> = {
  revision_almacen: 'Revisión de almacén',
  pendiente: 'Pendiente',
  aprobada: 'Aprobada',
  oc_creada: 'OC creada',
  confirmada_metodo: 'Método confirmado',
  oc_aprobada: 'OC aprobada',
  pagada: 'Pagada',
  recibida: 'Recibida',
  finalizada: 'Finalizada',
  cancelada: 'Cancelada',
  desistida_proveedor: 'Proveedor desistió',
  cuenta_abierta: 'Crédito / cuenta abierta',
  en_revision: 'En revisión',
  retenida: 'Retenida',
  descartada: 'Descartada',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Campos internos/ruidosos que NO aportan a un detalle legible (arreglos, JSON, marcas
 *  de tiempo técnicas, rutas de storage e IDs internos). */
const CAMPOS_OMITIR = new Set([
  'items', 'historial', 'datos', 'meta', 'pago_legs', 'seriales_billetes', 'renglones',
  'created_at', 'updated_at', 'oc_creada', 'oc_creada_en', 'aprobada_en', 'ejecutada_en',
  'pagada_en', 'pagada_at', 'recepcionada_en', 'confirmada_en', 'finalizada_en',
  'factura_path', 'adjuntos', 'fotos', 'orden_id', 'proveedor_id', 'empresa_id', 'user_id',
]);

function esCampoTecnico(k: string, par: [unknown, unknown]): boolean {
  if (CAMPOS_OMITIR.has(k)) return true;
  if (k.endsWith('_id') || k.endsWith('_path') || k.endsWith('_uuid')) return true;
  if (typeof par[0] === 'string' && UUID_RE.test(par[0].trim())) return true;
  if (typeof par[1] === 'string' && UUID_RE.test(par[1].trim())) return true;
  return false;
}

/** Valor legible corto para un cambio. Objetos/arreglos NO se muestran como "[object
 *  Object]": se resumen (cantidad de elementos o "datos"). */
function valLegible(v: unknown, campo?: string): string {
  if (v === null || v === undefined || v === '') return '(vacío)';
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  if (typeof v === 'number') return v.toLocaleString('es-VE', { maximumFractionDigits: 2 });
  if (Array.isArray(v)) return v.length ? `(${v.length} ${v.length === 1 ? 'elemento' : 'elementos'})` : '(vacío)';
  if (typeof v === 'object') return '(datos)';
  const s = String(v).trim();
  if (campo === 'estado' && ESTADO_LEGIBLE[s]) return ESTADO_LEGIBLE[s];
  if (ISO_TS_RE.test(s)) {
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleString('es-VE', {
        timeZone: 'America/Caracas',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  }
  if (s.length > 48) return s.slice(0, 48) + '…';
  return s;
}

/** ¿El par de valores es puramente estructural (objeto/arreglo en ambos lados)? No
 *  aporta como texto, así que se omite del detalle. */
function cambioEstructural(par: [unknown, unknown]): boolean {
  const esObj = (x: unknown) => x !== null && typeof x === 'object';
  return esObj(par[0]) && esObj(par[1]);
}

export interface EventoDescrito {
  icono: string;
  modulo: string;
  titulo: string;
  detalle: string[];
  /** Identificador interno, solo cuando la cosa no tiene un número propio. */
  referencia: string | null;
}

/** Describe un evento en lenguaje llano: título + líneas de detalle (para el timeline). */
export function describirEvento(e: AuditoriaEvento): EventoDescrito {
  const { modulo, icono } = moduloDe(e.tabla);
  /* `etiqueta` es el número con el que la gente conoce la cosa («SP-2026-0538»):
     ese sí va en el título. El `entidad_id` NO: «Creó en Inventario #bc3333be»
     no le dice nada a nadie. Cuando no hay etiqueta, el título dice qué pasó y
     el identificador queda aparte, como referencia para rastrear. */
  const ref = e.etiqueta ? ` ${e.etiqueta}` : '';
  const referencia = !e.etiqueta && e.entidad_id ? `#${e.entidad_id.slice(0, 8)}` : null;
  let titulo = ref
    ? `${ACCION_LABEL[e.accion]}${ref}`
    : `${ACCION_LABEL[e.accion]} un registro`;
  const detalle: string[] = [];

  // Acciones semánticas frecuentes.
  if (e.tabla === 'solicitudes_salida' && e.accion === 'update' && e.cambios?.estado) {
    const nuevo = String(e.cambios.estado[1] ?? '');
    if (nuevo === 'aprobada') titulo = `Aprobó la solicitud${ref}`;
    else if (nuevo === 'ejecutada') titulo = `Ejecutó (descontó stock) la solicitud${ref}`;
    else if (nuevo === 'cancelada') titulo = `Canceló la solicitud${ref}`;
  }

  if (e.accion === 'update' && e.cambios) {
    for (const [k, par] of Object.entries(e.cambios)) {
      if (k === 'estado' && e.tabla === 'solicitudes_salida') continue; // ya en el título
      if (esCampoTecnico(k, par)) continue;        // ruido interno (IDs, rutas, timestamps técnicos…)
      if (cambioEstructural(par)) continue;        // objeto→objeto: no aporta como texto
      const antes = valLegible(par[0], k);
      const despues = valLegible(par[1], k);
      if (antes === '(vacío)' && despues !== '(vacío)') {
        detalle.push(`${campoLabel(k)}: ${despues}`);
      } else {
        detalle.push(`${campoLabel(k)}: ${antes} → ${despues}`);
      }
    }
  }
  return { icono, modulo, titulo, detalle, referencia };
}

export interface AuditoriaFiltro { desde?: string | null; hasta?: string | null; userId?: string | null; tabla?: string | null; limit?: number }

interface ActividadRpcRow {
  tabla: string;
  actor: string | null;
  actor_name: string | null;
  ts: string;
  accion: string;
  detalle: string | null;
}

function accionDesdeMgg(accion: string | null | undefined): 'insert' | 'update' | 'delete' {
  const s = (accion ?? '').toLowerCase();
  if (/cre[oó]|alta|insert|registr/.test(s)) return 'insert';
  if (/elimin|anul|borr|delete|desactiv/.test(s)) return 'delete';
  return 'update';
}

let _nombresCache: { at: number; porId: Map<string, string>; porEmail: Map<string, string> } | null = null;

/** Mapa de nombre completo (nombre + apellido) desde `usuarios` y respaldo en `personal`. */
export async function cargarMapaNombresCompletos(): Promise<{ porId: Map<string, string>; porEmail: Map<string, string> }> {
  if (_nombresCache && Date.now() - _nombresCache.at < 60_000) {
    return { porId: _nombresCache.porId, porEmail: _nombresCache.porEmail };
  }
  const porId = new Map<string, string>();
  const porEmail = new Map<string, string>();
  try {
    const [{ data: us }, { data: pe }] = await Promise.all([
      supabase.from('usuarios').select('id, email, nombre, apellido'),
      supabase.from('personal').select('correo, nombre, apellido'),
    ]);
    const personalPorEmail = new Map<string, string>();
    for (const p of (pe ?? []) as Array<{ correo?: string | null; nombre?: string | null; apellido?: string | null }>) {
      const c = (p.correo ?? '').trim().toLowerCase();
      const full = `${p.nombre ?? ''} ${p.apellido ?? ''}`.replace(/\s+/g, ' ').trim();
      if (c && full) personalPorEmail.set(c, full);
    }
    for (const u of (us ?? []) as Array<{ id: string; email?: string | null; nombre?: string | null; apellido?: string | null }>) {
      const em = (u.email ?? '').trim().toLowerCase();
      const uFull = `${u.nombre ?? ''} ${u.apellido ?? ''}`.replace(/\s+/g, ' ').trim();
      const tieneApellido = Boolean((u.apellido ?? '').trim());
      const pFull = em ? personalPorEmail.get(em) : undefined;
      const elegido = tieneApellido ? uFull : (pFull && pFull.length > uFull.length ? pFull : uFull);
      if (elegido) {
        porId.set(u.id, elegido);
        if (em) porEmail.set(em, elegido);
      }
    }
    for (const [em, full] of personalPorEmail.entries()) {
      if (!porEmail.has(em)) porEmail.set(em, full);
    }
  } catch { /* sin permiso o sin red */ }
  _nombresCache = { at: Date.now(), porId, porEmail };
  return { porId, porEmail };
}

/** Lista eventos de auditoría desde la RPC `auditoria_actividad` de MGG (más recientes primero). */
export async function listEventos(f: AuditoriaFiltro = {}): Promise<AuditoriaEvento[]> {
  const desde = f.desde ? `${f.desde}T00:00:00` : '2020-01-01T00:00:00';
  const hasta = f.hasta ? `${f.hasta}T23:59:59.999` : `${new Date().toLocaleDateString('en-CA')}T23:59:59.999`;
  const [{ data, error }, nombres] = await Promise.all([
    supabase.rpc('auditoria_actividad', {
      p_desde: desde,
      p_hasta: hasta,
      p_actor: f.userId?.trim() || null,
      p_limit: f.limit ?? 8000,
    }),
    cargarMapaNombresCompletos(),
  ]);
  if (error) throw error;
  const rows = (data ?? []) as ActividadRpcRow[];
  const out: AuditoriaEvento[] = [];
  const ES_ACTOR_INTERNO = (v: string | null | undefined) =>
    /^(postgres|supabase_admin|service_role|authenticator|anon|sistema|system)$/i.test((v ?? '').trim());

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (f.tabla && r.tabla !== f.tabla) continue;
    const rawActor = r.actor?.trim() || null;
    const rawName = r.actor_name?.trim() || null;
    const actorEsInterno = !rawActor || ES_ACTOR_INTERNO(rawActor);
    const nameEsInterno = !rawName || ES_ACTOR_INTERNO(rawName);
    const email = actorEsInterno ? null : rawActor;
    const nombreLimpio = nameEsInterno ? null : rawName;
    const claveUsuario = (email || nombreLimpio || '—sistema—').toLowerCase();
    const etiqueta = r.detalle?.trim() || null;
    const full = email ? nombres.porEmail.get(email.toLowerCase()) : undefined;
    out.push({
      id: i + 1,
      at: r.ts,
      user_id: claveUsuario,
      email,
      nombre: full || nombreLimpio || email || 'Sistema',
      tabla: r.tabla,
      accion: accionDesdeMgg(r.accion),
      entidad_id: null,
      etiqueta,
      cambios: null,
    });
  }
  return out;
}

/* ─────────── Agregados (para los gráficos) ─────────── */

export interface ConteoUsuario { user_id: string; nombre: string; email: string; eventos: number }
export function eventosPorUsuario(evs: AuditoriaEvento[]): ConteoUsuario[] {
  const m = new Map<string, ConteoUsuario>();
  for (const e of evs) {
    const key = e.user_id ?? '—sistema—';
    const cur = m.get(key) ?? { user_id: key, nombre: e.nombre || e.email || 'Sistema', email: e.email || '', eventos: 0 };
    if (e.nombre && !e.nombre.includes('@') && (!cur.nombre || cur.nombre.includes('@'))) {
      cur.nombre = e.nombre;
    }
    cur.eventos += 1;
    m.set(key, cur);
  }
  return Array.from(m.values()).sort((a, b) => b.eventos - a.eventos);
}

export interface ConteoDia { dia: string; eventos: number }
/** Eventos por día (YYYY-MM-DD, zona Venezuela), orden cronológico. */
export function eventosPorDia(evs: AuditoriaEvento[]): ConteoDia[] {
  const m = new Map<string, number>();
  for (const e of evs) {
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(e.at));
    m.set(dia, (m.get(dia) ?? 0) + 1);
  }
  return Array.from(m.entries()).map(([dia, eventos]) => ({ dia, eventos })).sort((a, b) => a.dia.localeCompare(b.dia));
}

export interface ConteoModulo { modulo: string; icono: string; eventos: number }
export function eventosPorModulo(evs: AuditoriaEvento[]): ConteoModulo[] {
  const m = new Map<string, ConteoModulo>();
  for (const e of evs) {
    const { modulo, icono } = moduloDe(e.tabla);
    const cur = m.get(modulo) ?? { modulo, icono, eventos: 0 };
    cur.eventos += 1;
    m.set(modulo, cur);
  }
  return Array.from(m.values()).sort((a, b) => b.eventos - a.eventos);
}

/** Agrupa los eventos por día (YYYY-MM-DD) para el timeline del detalle. */
export function agruparPorDia(evs: AuditoriaEvento[]): { dia: string; eventos: AuditoriaEvento[] }[] {
  const m = new Map<string, AuditoriaEvento[]>();
  for (const e of evs) {
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(e.at));
    (m.get(dia) ?? m.set(dia, []).get(dia)!).push(e);
  }
  return Array.from(m.entries()).map(([dia, eventos]) => ({ dia, eventos })).sort((a, b) => b.dia.localeCompare(a.dia));
}
