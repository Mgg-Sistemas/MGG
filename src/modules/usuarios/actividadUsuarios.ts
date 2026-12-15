/* ============================================================
   Golden Touch · Usuarios · Resumen de Actividad (supervisión)
   Qué usuarios se conectan y cuánto tiempo duran en el sistema.
   Se nutre de `sesiones_usuario` (latido cada 60 s desde la app).
   "Conectado" = su último latido es de hace menos de 3 min.
   Exporta a PDF con vista previa.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import { previewPdf } from '@/shared/lib/reportePreview';
import { anchoLogoPdf, dibujarLogoPdf } from '@/shared/lib/pdfLogo';

/** Una sesión está "conectada" si latió en los últimos 3 minutos (latido = 60 s). */
const VENTANA_CONECTADO_MS = 3 * 60 * 1000;

export interface SesionRow {
  id: string;
  user_id: string;
  email: string;
  nombre: string;
  inicio: string;
  ultimo_latido: string;
  duracionMin: number;   // ultimo_latido − inicio (minutos)
  conectado: boolean;
}

export interface UsuarioActividad {
  user_id: string;
  nombre: string;
  email: string;
  sesiones: number;
  totalMin: number;
  conectado: boolean;
  ultimaActividad: string;
}

interface SesionRaw {
  id: string;
  usuario_id: string | null;
  email: string | null;
  nombre: string | null;
  started_at: string;
  last_seen_at: string;
  ended_at: string | null;
}

function aRow(s: SesionRaw, ahora: number): SesionRow {
  const ini = new Date(s.started_at).getTime();
  const fin = new Date(s.last_seen_at).getTime();
  const claveUsuario = (s.email || s.usuario_id || s.id).trim().toLowerCase();
  return {
    id: s.id,
    user_id: claveUsuario,
    email: s.email ?? '',
    nombre: s.nombre || s.email || '—',
    inicio: s.started_at,
    ultimo_latido: s.last_seen_at,
    duracionMin: Math.max(0, Math.round((fin - ini) / 60000)),
    conectado: !s.ended_at && ahora - fin < VENTANA_CONECTADO_MS,
  };
}

/** Sesiones iniciadas en el rango (fechas YYYY-MM-DD o null = todo), desde `user_sessions` (MGG). */
export async function listSesiones(desde: string | null, hasta: string | null): Promise<SesionRow[]> {
  let q = supabase
    .from('user_sessions')
    .select('id, usuario_id, email, nombre, started_at, last_seen_at, ended_at')
    .order('last_seen_at', { ascending: false });
  if (desde) q = q.gte('started_at', `${desde}T00:00:00`);
  if (hasta) q = q.lte('started_at', `${hasta}T23:59:59.999`);
  const [{ data, error }, { cargarMapaNombresCompletos }] = await Promise.all([
    q,
    import('@/modules/auditoria/auditoria.repository'),
  ]);
  if (error) throw error;
  const nombres = await cargarMapaNombresCompletos().catch(() => null);
  const ahora = Date.now();
  return ((data ?? []) as SesionRaw[]).map((s) => {
    const row = aRow(s, ahora);
    const full = nombres?.porId.get(row.user_id) ?? (row.email ? nombres?.porEmail.get(row.email.trim().toLowerCase()) : undefined);
    return full ? { ...row, nombre: full } : row;
  });
}

/** Solo lo que está conectado AHORA (sesión abierta y último latido reciente), uno por usuario. */
export async function usuariosConectados(): Promise<SesionRow[]> {
  const desdeIso = new Date(Date.now() - VENTANA_CONECTADO_MS).toISOString();
  const { data, error } = await supabase
    .from('user_sessions')
    .select('id, usuario_id, email, nombre, started_at, last_seen_at, ended_at')
    .is('ended_at', null)
    .gte('last_seen_at', desdeIso)
    .order('last_seen_at', { ascending: false });
  if (error) throw error;
  const ahora = Date.now();
  const vistos = new Set<string>();
  const out: SesionRow[] = [];
  for (const s of (data ?? []) as SesionRaw[]) {
    const row = aRow(s, ahora);
    if (vistos.has(row.user_id)) continue;   // la sesión más reciente por usuario
    vistos.add(row.user_id);
    out.push(row);
  }
  return out;
}

/** Acumula por usuario: nº de sesiones y tiempo total en el sistema. */
export function resumenPorUsuario(rows: SesionRow[]): UsuarioActividad[] {
  const map = new Map<string, UsuarioActividad>();
  for (const r of rows) {
    const cur = map.get(r.user_id) ?? {
      user_id: r.user_id, nombre: r.nombre, email: r.email,
      sesiones: 0, totalMin: 0, conectado: false, ultimaActividad: r.ultimo_latido,
    };
    cur.sesiones += 1;
    cur.totalMin += r.duracionMin;
    cur.conectado = cur.conectado || r.conectado;
    if (r.ultimo_latido > cur.ultimaActividad) cur.ultimaActividad = r.ultimo_latido;
    map.set(r.user_id, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.totalMin - a.totalMin);
}

/** "2h 15m" / "45m" a partir de minutos. */
export function fmtDuracion(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h > 0) return `${h}h ${r}m`;
  return `${r}m`;
}

export function rangoLabel(desde: string | null, hasta: string | null): string {
  if (desde && hasta) return `Del ${desde} al ${hasta}`;
  if (desde) return `Desde ${desde}`;
  if (hasta) return `Hasta ${hasta}`;
  return 'Todo el período';
}

/* ──────────── PDF (vista previa) ──────────── */
async function construirPdf(conectados: SesionRow[], porUsuario: UsuarioActividad[], sesiones: SesionRow[], desde: string | null, hasta: string | null) {
  const [{ jsPDF }, { default: autoTable }, fmt, { loadLogoPdfDataUrl }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    import('@/shared/lib/format'),
    import('@/shared/lib/pdfLogo'),
  ]);
  const logo = await loadLogoPdfDataUrl().catch(() => null);
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const MARGIN = 56.69; // 2 cm por lado
  let y = MARGIN;
  if (logo) { dibujarLogoPdf(doc, logo, MARGIN, y, 46); }
  const tx = logo ? MARGIN + anchoLogoPdf(46) + 12 : MARGIN;
  doc.setTextColor(255, 138, 0); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
  doc.text('Resumen de actividad de usuarios', tx, y + 18);
  doc.setTextColor(80, 80, 80); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text(`GOLDEN TOUCH 1127 C.A. · ${fmt.dateTime(new Date().toISOString())} · ${rangoLabel(desde, hasta)}`, tx, y + 33);
  doc.setTextColor(0, 0, 0);
  y += 60;

  const lastY = () => {
    // @ts-expect-error plugin
    return (doc.lastAutoTable?.finalY ?? y);
  };

  // Conectados ahora
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  doc.text(`Conectados ahora · ${conectados.length}`, MARGIN, y);
  autoTable(doc, {
    startY: y + 6,
    head: [['Usuario', 'Correo', 'Conectado desde', 'Tiempo en sistema', 'Última actividad']],
    body: conectados.length
      ? conectados.map((s) => [s.nombre, s.email, fmt.dateTime(s.inicio), fmtDuracion(s.duracionMin), fmt.dateTime(s.ultimo_latido)])
      : [['—', 'Nadie conectado en este momento', '', '', '']],
    theme: 'grid',
    headStyles: { fillColor: [16, 185, 129], textColor: 255, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 3 },
    margin: MARGIN,
  });
  y = lastY() + 16;

  // Por usuario
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  doc.text('Tiempo por usuario', MARGIN, y);
  autoTable(doc, {
    startY: y + 6,
    head: [['Usuario', 'Correo', 'Sesiones', 'Tiempo total', 'Estado']],
    body: porUsuario.map((u) => [u.nombre, u.email, String(u.sesiones), fmtDuracion(u.totalMin), u.conectado ? 'Conectado' : '—']),
    theme: 'grid',
    headStyles: { fillColor: [255, 138, 0], textColor: 255, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 3 },
    columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' } },
    margin: MARGIN,
  });
  y = lastY() + 16;

  // Detalle de sesiones
  if (y > doc.internal.pageSize.getHeight() - 120) { doc.addPage(); y = MARGIN; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  doc.text(`Sesiones · ${sesiones.length}`, MARGIN, y);
  autoTable(doc, {
    startY: y + 6,
    head: [['Usuario', 'Inicio', 'Última actividad', 'Duración', 'Estado']],
    body: sesiones.map((s) => [s.nombre, fmt.dateTime(s.inicio), fmt.dateTime(s.ultimo_latido), fmtDuracion(s.duracionMin), s.conectado ? 'Conectado' : 'Cerrada']),
    theme: 'striped',
    headStyles: { fillColor: [255, 138, 0], textColor: 255, fontSize: 7 },
    styles: { fontSize: 7, cellPadding: 2.5 },
    columnStyles: { 3: { halign: 'right' } },
    margin: MARGIN,
  });

  return doc;
}

export async function descargarActividadPdf(conectados: SesionRow[], porUsuario: UsuarioActividad[], sesiones: SesionRow[], desde: string | null, hasta: string | null): Promise<void> {
  const doc = await construirPdf(conectados, porUsuario, sesiones, desde, hasta);
  previewPdf(doc, `actividad-usuarios-${new Date().toISOString().slice(0, 10)}.pdf`);
}
