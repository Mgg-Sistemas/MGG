import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useRealtime } from '@/shared/lib/useRealtime';
import { toast } from '@/shared/ui/Toast';
import { BarChart, HBarChart, LineChart, type ChartPoint } from '@/shared/ui/Chart';
import { dateTime } from '@/shared/lib/format';
import {
  listSesiones, usuariosConectados, resumenPorUsuario, fmtDuracion,
  type SesionRow, type UsuarioActividad,
} from '@/modules/usuarios/actividadUsuarios';
import {
  listEventos, eventosPorUsuario, eventosPorDia, eventosPorModulo, agruparPorDia,
  describirEvento, moduloDe, type AuditoriaEvento,
} from './auditoria.repository';
import { descargarAuditoriaResumenPdf, descargarAuditoriaUsuarioPdf } from './auditoriaPdf';
import {
  filtrarEventosAuditoria, filtrarSesionesAuditoria, resumirAcciones,
  type AccionAuditoria,
} from './auditoriaReporte';
import { ReporteDinamicoAuditoriaModal } from './ReporteDinamicoAuditoriaModal';
import { SearchMultiSelect } from '@/shared/ui/SearchMultiSelect';
import { Iniciales } from '@/shared/ui/Iniciales';
import './auditoria.css';

type Rango = 'hoy' | '7' | 'mes' | 'todo' | 'rango';
const hoyISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
function restarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() - n);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
const inicioMes = (iso: string) => `${iso.slice(0, 7)}-01`;

/** Tiempo de conexión por día (min) de un conjunto de sesiones. */
function conexionPorDia(sesiones: SesionRow[]): { dia: string; min: number }[] {
  const m = new Map<string, number>();
  for (const s of sesiones) {
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(s.inicio));
    m.set(dia, (m.get(dia) ?? 0) + s.duracionMin);
  }
  return Array.from(m.entries()).map(([dia, min]) => ({ dia, min })).sort((a, b) => a.dia.localeCompare(b.dia));
}

export function AuditoriaPage() {
  const { can, isAdmin } = usePermissions();
  // 11/11/2026: la entrada la decide el permiso «Auditoría» de la matriz (el admin pasa siempre por can()).
  const puedeVer = can('auditoria');
  const puedeVerVersion = isAdmin || can('auditoria', 'full');

  const [rango, setRango] = useState<Rango>('7');
  const [desde, setDesde] = useState(restarDias(hoyISO(), 6));
  const [hasta, setHasta] = useState(hoyISO());
  const { d, h } = useMemo(() => {
    const hoy = hoyISO();
    if (rango === 'hoy') return { d: hoy, h: hoy };
    if (rango === '7') return { d: restarDias(hoy, 6), h: hoy };
    if (rango === 'mes') return { d: inicioMes(hoy), h: hoy };
    if (rango === 'todo') return { d: null as string | null, h: null as string | null };
    return { d: desde, h: hasta };
  }, [rango, desde, hasta]);

  const [sesiones, setSesiones] = useState<SesionRow[]>([]);
  const [conectados, setConectados] = useState<SesionRow[]>([]);
  const [eventos, setEventos] = useState<AuditoriaEvento[]>([]);
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<{ user_id: string; nombre: string; email: string } | null>(null);
  // Filtros interactivos en pantalla
  const [usuariosFiltro, setUsuariosFiltro] = useState<string[]>([]);
  const [modulosFiltro, setModulosFiltro] = useState<string[]>([]);
  const [accionesFiltro, setAccionesFiltro] = useState<AccionAuditoria[]>([]);
  const [textoFiltro, setTextoFiltro] = useState('');
  const [diasExpandidos, setDiasExpandidos] = useState<Record<string, boolean>>({});
  const [reporteAbierto, setReporteAbierto] = useState(false);
  // Cuántos días del timeline se muestran de entrada en el panorama.
  const [diasVisibles, setDiasVisibles] = useState(3);

  /* `silencioso`: refresca los datos SIN vaciar la pantalla. La auditoría
     escucha los eventos de todo el sistema, así que cualquier acción de
     cualquier usuario disparaba una recarga que ponía «Cargando…» y dejaba
     la pantalla en blanco a cada rato: era inusable. */
  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    try {
      const [ses, con, evs, usRes] = await Promise.all([
        listSesiones(d, h).catch(() => [] as SesionRow[]),
        usuariosConectados().catch(() => [] as SesionRow[]),
        listEventos({ desde: d, hasta: h, limit: 4000 }).catch(() => [] as AuditoriaEvento[]),
        supabase.from('usuarios').select('email, nombre, apellido').then((r) => r.data ?? [], () => []),
      ]);
      const nombresPorEmail = new Map<string, string>();
      for (const u of usRes as { email?: string | null; nombre?: string | null; apellido?: string | null }[]) {
        const em = (u.email ?? '').trim().toLowerCase();
        const nom = [u.nombre, u.apellido].map((x) => (x ?? '').trim()).filter(Boolean).join(' ');
        if (em && nom) nombresPorEmail.set(em, nom);
      }
      for (const s of [...ses, ...con]) {
        const em = (s.email ?? '').trim().toLowerCase();
        const nom = (s.nombre ?? '').trim();
        if (em && nom && !nom.includes('@') && !nombresPorEmail.has(em)) {
          nombresPorEmail.set(em, nom);
        }
      }
      const resolverNombre = (email?: string | null, actual?: string | null) => {
        const em = (email ?? '').trim().toLowerCase();
        const nom = (actual ?? '').trim();
        if (nom && !nom.includes('@') && nom !== '—') return nom;
        return (em ? nombresPorEmail.get(em) : undefined) || nom || email || 'Sistema';
      };
      setSesiones(ses.map((s) => ({ ...s, nombre: resolverNombre(s.email, s.nombre) })));
      setConectados(con.map((s) => ({ ...s, nombre: resolverNombre(s.email, s.nombre) })));
      setEventos(evs.map((e) => ({ ...e, nombre: resolverNombre(e.email, e.nombre) })));
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cargar la auditoría', 'error'); }
    finally { setLoading(false); }
  }, [d, h]);
  useEffect(() => { void cargar(); }, [cargar]);

  /* En vivo, pero sin sobresaltos: se agrupan los avisos que llegan juntos y
     se refresca una sola vez, en silencio. Hay un aviso discreto de que
     llegaron novedades, en vez de que la pantalla se rehaga sola. */
  const [hayNovedades, setHayNovedades] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 12/11/2026: `sesiones_usuario` salió de Realtime (es el latido de cada usuario, una
  // escritura por minuto por persona: la tabla que más se escribía). Los conectados y el
  // tiempo de conexión se refrescan solos cada minuto, solo con la pantalla a la vista.
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void cargar(true);
    }, 60_000);
    return () => clearInterval(id);
  }, [cargar]);
  useRealtime(['user_sessions'], () => {
    setHayNovedades(true);
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      void cargar(true).then(() => setHayNovedades(false));
    }, 4000);
  });
  useEffect(() => () => { if (temporizador.current) clearTimeout(temporizador.current); }, []);

  const { opcionesUsuarios, labelPorUsuario, usuarioPorLabel } = useMemo(() => {
    const todos = new Map<string, string>();
    for (const s of sesiones) {
      const lbl = s.email ? `${s.nombre || s.email} (${s.email})` : (s.nombre || 'Usuario');
      todos.set(s.user_id, lbl);
    }
    for (const e of eventos) {
      const k = e.user_id ?? '—sistema—';
      if (!todos.has(k)) {
        const nom = e.nombre || e.email || 'Sistema';
        todos.set(k, e.email && e.nombre ? `${nom} (${e.email})` : nom);
      }
    }
    const hayOtroFiltro = modulosFiltro.length > 0 || accionesFiltro.length > 0 || textoFiltro.trim().length > 0;
    const disponibles = new Map<string, string>();
    if (!hayOtroFiltro) {
      for (const [k, lbl] of todos.entries()) disponibles.set(k, lbl);
    } else {
      const evs = filtrarEventosAuditoria(eventos, {
        modulos: modulosFiltro,
        acciones: accionesFiltro,
        texto: textoFiltro,
      });
      for (const e of evs) {
        const k = e.user_id ?? '—sistema—';
        if (todos.has(k)) disponibles.set(k, todos.get(k)!);
      }
      for (const k of usuariosFiltro) {
        if (todos.has(k)) disponibles.set(k, todos.get(k)!);
      }
    }
    const rev = new Map<string, string>();
    for (const [k, lbl] of todos.entries()) rev.set(lbl, k);
    return {
      opcionesUsuarios: Array.from(disponibles.values()).sort((a, b) => a.localeCompare(b, 'es')),
      labelPorUsuario: todos,
      usuarioPorLabel: rev,
    };
  }, [sesiones, eventos, modulosFiltro, accionesFiltro, textoFiltro, usuariosFiltro]);

  const opcionesModulos = useMemo<string[]>(() => {
    const evs = filtrarEventosAuditoria(eventos, {
      usuarios: usuariosFiltro,
      acciones: accionesFiltro,
      texto: textoFiltro,
    });
    const set = new Set<string>(modulosFiltro);
    for (const e of evs) set.add(moduloDe(e.tabla).modulo);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [eventos, usuariosFiltro, accionesFiltro, textoFiltro, modulosFiltro]);

  const hayFiltrosActivos = usuariosFiltro.length > 0 || modulosFiltro.length > 0 || accionesFiltro.length > 0 || textoFiltro.trim().length > 0;

  const eventosFiltrados = useMemo(
    () =>
      filtrarEventosAuditoria(eventos, {
        usuarios: usuariosFiltro,
        modulos: modulosFiltro,
        acciones: accionesFiltro,
        texto: textoFiltro,
      }),
    [eventos, usuariosFiltro, modulosFiltro, accionesFiltro, textoFiltro],
  );

  const sesionesFiltradas = useMemo(
    () => filtrarSesionesAuditoria(sesiones, usuariosFiltro),
    [sesiones, usuariosFiltro],
  );

  const porUsuario = useMemo(() => resumenPorUsuario(sesionesFiltradas), [sesionesFiltradas]);
  const evPorUsuario = useMemo(() => eventosPorUsuario(eventosFiltrados), [eventosFiltrados]);
  const evPorDia = useMemo(() => eventosPorDia(eventosFiltrados), [eventosFiltrados]);
  const evPorModulo = useMemo(() => eventosPorModulo(eventosFiltrados), [eventosFiltrados]);
  const resumenAcc = useMemo(() => resumirAcciones(eventosFiltrados), [eventosFiltrados]);
  const conexTotal = useMemo(() => porUsuario.reduce((a, u) => a + u.totalMin, 0), [porUsuario]);

  const toggleAccionFiltro = (acc: AccionAuditoria) => {
    setAccionesFiltro((prev) => (prev.includes(acc) ? prev.filter((x) => x !== acc) : [...prev, acc]));
  };
  const limpiarFiltros = () => {
    setUsuariosFiltro([]);
    setModulosFiltro([]);
    setAccionesFiltro([]);
    setTextoFiltro('');
  };

  // Índices por usuario para el detalle.
  const evCountByUser = useMemo(() => {
    const m = new Map<string, number>(); evPorUsuario.forEach((u) => m.set(u.user_id, u.eventos)); return m;
  }, [evPorUsuario]);

  if (!puedeVer) {
    return <div className="page"><div className="card"><p className="muted" style={{ margin: 0 }}>Tu rol no tiene permiso para ver Auditoría. Pídelo en Usuarios → Roles y permisos.</p></div></div>;
  }

  /* ─────────── DETALLE de un usuario ─────────── */
  if (sel) {
    const sesU = sesiones.filter((s) => s.user_id === sel.user_id);
    const evU = filtrarEventosAuditoria(
      eventos.filter((e) => e.user_id === sel.user_id),
      { modulos: modulosFiltro, acciones: accionesFiltro, texto: textoFiltro },
    );
    const resumenU = resumirAcciones(evU);
    const conexU = conexPorDiaChart(conexionPorDia(sesU));
    const totalMinU = sesU.reduce((a, s) => a + s.duracionMin, 0);
    const porDiaU = agruparPorDia(evU);
    const conectadoU = conectados.some((c) => c.user_id === sel.user_id);

    const pdfUsuario = async () => {
      try {
        await descargarAuditoriaUsuarioPdf({
          nombre: sel.nombre, email: sel.email, rango: rangoTexto(d, h), conectado: conectadoU,
          tiempoTotal: fmtDuracion(totalMinU), sesiones: sesU.length, acciones: evU.length, diasActivos: porDiaU.length,
          porDia: conexionPorDia(sesU).map((r) => ({ dia: diaLegible(r.dia), tiempo: fmtDuracion(r.min) })),
          timeline: porDiaU.flatMap(({ dia, eventos: evs }) => evs.map((e) => {
            const desc = describirEvento(e);
            // Cap de campos para que la celda no crezca de más (igual que en pantalla).
            const campos = desc.detalle.slice(0, 8).join(' · ');
            const extra = desc.detalle.length > 8 ? ` (+${desc.detalle.length - 8})` : '';
            return {
              fecha: diaLegible(dia),
              hora: new Date(e.at).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' }),
              // El PDF no tiene columna de módulo: va delante del título para
              // que el papel diga lo mismo que la pantalla.
              titulo: `${desc.modulo} · ${desc.titulo}${desc.referencia ? ` ${desc.referencia}` : ''}`,
              detalle: campos + extra,
            };
          })),
        });
      } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'); }
    };

    return (
      <div className="page">
        <div className="page-head">
          <div>
            <button className="btn btn-ghost btn-sm" onClick={() => setSel(null)}>← Volver a la auditoría</button>
            <h1 style={{ margin: '.4rem 0 .25rem' }}>
              {sel.nombre} {conectadoU && <span className="badge success" style={{ fontSize: '.7rem' }}>● Conectado</span>}
            </h1>
            <p className="muted hint" style={{ margin: 0 }}>{sel.email} · {rangoTexto(d, h)}</p>
          </div>
          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => setReporteAbierto(true)}>📊 Reporte dinámico</button>
            <button className="btn btn-ghost" onClick={() => void pdfUsuario()}>🖨 Vista previa PDF</button>
          </div>
        </div>

        <RangoSelector rango={rango} setRango={setRango} desde={desde} hasta={hasta} setDesde={setDesde} setHasta={setHasta} />

        <BarraFiltrosAuditoria
          mostrarUsuarios={false}
          opcionesUsuarios={opcionesUsuarios}
          usuariosSel={[]}
          onUsuariosChange={() => {}}
          opcionesModulos={opcionesModulos}
          modulosSel={modulosFiltro}
          onModulosChange={setModulosFiltro}
          accionesSel={accionesFiltro}
          onToggleAccion={toggleAccionFiltro}
          texto={textoFiltro}
          onTextoChange={setTextoFiltro}
          onLimpiar={limpiarFiltros}
        />

        <div className="kpi-grid" style={{ marginTop: '1rem' }}>
          <Kpi titulo="Tiempo conectado" valor={fmtDuracion(totalMinU)} nota={`${sesU.length} sesión(es)`} destacado />
          <Kpi titulo="Acciones registradas" valor={String(evU.length)} nota={`Creó ${resumenU.creaciones} · Editó ${resumenU.ediciones} · Eliminó ${resumenU.eliminaciones}`} />
          <Kpi titulo="Días activos" valor={String(porDiaU.length)} nota="con actividad" />
          <Kpi titulo="Última actividad" valor={sesU[0] ? dateTime(sesU[0].ultimo_latido) : '—'} nota="" />
        </div>

        <div className="card" style={{ marginBottom: '1rem' }}>
          <div className="card-title" style={{ marginBottom: '.4rem' }}>Tiempo conectado por día</div>
          <BarChart data={conexU} color="var(--info)" yFormatter={(n) => fmtDuracion(n)} emptyMessage="Sin sesiones en el período." />
        </div>

        {/* Línea de tiempo de acciones, por día */}
        <div className="card">
          <div className="card-title" style={{ marginBottom: '.5rem' }}>Detalle de acciones ({evU.length})</div>
          {loading ? <CargaModulo tipo="tabla" etiqueta={"Cargando…"} /> : porDiaU.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Sin acciones registradas en el período.</p>
          ) : porDiaU.map(({ dia, eventos: evs }) => (
            <div key={dia} className="aud-dia">
              <div className="aud-dia-head">
                {diaLegible(dia)} <span className="aud-dia-n">· {evs.length} acción(es)</span>
              </div>
              {/* Secuencia sobre un riel: se ve el orden y el volumen del día. */}
              <ol className="aud-riel">
                {evs.map((e) => <EventoFila key={e.id} e={e} />)}
              </ol>
            </div>
          ))}
        </div>

        {reporteAbierto && (
          <ReporteDinamicoAuditoriaModal
            eventos={eventos}
            sesiones={sesiones}
            rangoLabel={rangoTexto(d, h)}
            usuariosIniciales={[sel.user_id]}
            modulosIniciales={modulosFiltro}
            accionesIniciales={accionesFiltro}
            textoInicial={textoFiltro}
            onClose={() => setReporteAbierto(false)}
          />
        )}
      </div>
    );
  }

  /* ─────────── OVERVIEW ─────────── */
  const barsConexion: ChartPoint[] = porUsuario.slice(0, 15).map((u) => ({ label: u.nombre, value: u.totalMin, tooltip: `${u.nombre}: ${fmtDuracion(u.totalMin)} · ${u.sesiones} sesión(es)` }));
  const barsEventos: ChartPoint[] = evPorUsuario.slice(0, 15).map((u) => ({ label: u.nombre, value: u.eventos, tooltip: `${u.nombre}: ${u.eventos} acción(es)` }));
  const lineaDia: ChartPoint[] = evPorDia.map((x) => ({ label: x.dia.slice(5), value: x.eventos, tooltip: `${diaLegible(x.dia)}: ${x.eventos} acción(es)` }));
  const barsModulo: ChartPoint[] = evPorModulo.slice(0, 12).map((x) => ({ label: `${x.icono} ${x.modulo}`, value: x.eventos, tooltip: `${x.modulo}: ${x.eventos} acción(es)` }));

  const abrirUsuario = (u: { user_id: string; nombre: string; email: string }) => setSel(u);

  const pdfResumen = async () => {
    try {
      await descargarAuditoriaResumenPdf({
        rango: rangoTexto(d, h),
        conectados: conectados.length,
        tiempoTotal: fmtDuracion(conexTotal),
        usuariosActivos: porUsuario.length,
        accionesTotal: eventosFiltrados.length,
        usuarios: porUsuarioConEventos(porUsuario, evPorUsuario).map((u) => ({
          nombre: u.nombre, email: u.email, sesiones: u.sesiones,
          tiempo: fmtDuracion(u.totalMin), acciones: evCountByUser.get(u.user_id) ?? 0, conectado: u.conectado,
        })),
        modulos: evPorModulo.map((m) => ({ modulo: m.modulo, icono: m.icono, acciones: m.eventos })),
      });
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            Auditoría de usuarios{' '}
            {hayNovedades && <span className="aud-novedades">● Hay actividad nueva…</span>}
          </h1>
          <p className="muted hint" style={{ margin: '.25rem 0 0', maxWidth: '72ch' }}>Quién se conecta, cuánto tiempo y qué hace (cambios, aprobaciones, registros). Filtra o abre el reporte dinámico para consultar todo.</p>
        </div>
        <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => setReporteAbierto(true)} disabled={loading}>📊 Reporte dinámico</button>
          <button className="btn btn-ghost" onClick={() => void pdfResumen()} disabled={loading}>🖨 Vista previa PDF</button>
        </div>
      </div>

      {/* Versión y commit desplegado (solo administradores o full control en Auditoría) */}
      {puedeVerVersion && (
        <div
          className="card"
          style={{
            padding: '.55rem .9rem',
            marginBottom: '.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '.75rem',
            flexWrap: 'wrap',
            fontSize: '.82rem',
            background: 'rgba(245, 158, 11, 0.06)',
            borderColor: 'rgba(245, 158, 11, 0.28)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '.65rem', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700, color: '#fbbf24' }}>🔖 Versión desplegada</span>
            <code className="mono" style={{ padding: '.1rem .4rem', borderRadius: '5px', background: 'rgba(148,163,184,0.14)', fontWeight: 700 }}>
              {import.meta.env.VITE_APP_VERSION || '—'}
            </code>
            <span className="muted">·</span>
            <span>
              <span className="muted">Autor:</span>{' '}
              <strong>{import.meta.env.VITE_APP_COMMIT_AUTHOR || '—'}</strong>
            </span>
            <span className="muted">·</span>
            <span>
              <span className="muted">Commit:</span>{' '}
              <span>{import.meta.env.VITE_APP_COMMIT_TITLE || '—'}</span>
            </span>
            {import.meta.env.VITE_APP_COMMIT_DATE && (
              <>
                <span className="muted">·</span>
                <span className="muted">{dateTime(import.meta.env.VITE_APP_COMMIT_DATE)}</span>
              </>
            )}
          </div>
        </div>
      )}

      <RangoSelector rango={rango} setRango={setRango} desde={desde} hasta={hasta} setDesde={setDesde} setHasta={setHasta} />

      <BarraFiltrosAuditoria
        mostrarUsuarios
        opcionesUsuarios={opcionesUsuarios}
        usuariosSel={usuariosFiltro.map((id) => labelPorUsuario.get(id) ?? id)}
        onUsuariosChange={(lbls) => setUsuariosFiltro(lbls.map((l) => usuarioPorLabel.get(l) ?? l))}
        opcionesModulos={opcionesModulos}
        modulosSel={modulosFiltro}
        onModulosChange={setModulosFiltro}
        accionesSel={accionesFiltro}
        onToggleAccion={toggleAccionFiltro}
        texto={textoFiltro}
        onTextoChange={setTextoFiltro}
        onLimpiar={limpiarFiltros}
      />

      <div className="kpi-grid" style={{ marginTop: '1rem' }}>
        <Kpi titulo="Conectados ahora" valor={String(conectados.length)} nota="latido < 3 min" destacado />
        <Kpi titulo="Tiempo total conectado" valor={fmtDuracion(conexTotal)} nota={`${sesionesFiltradas.length} sesión(es)`} />
        <Kpi titulo="Usuarios activos" valor={String(porUsuario.length)} nota={`${resumenAcc.modulosDistintos} módulo(s)`} />
        <Kpi titulo="Acciones registradas" valor={String(eventosFiltrados.length)} nota={`Creó ${resumenAcc.creaciones} · Editó ${resumenAcc.ediciones} · Eliminó ${resumenAcc.eliminaciones}`} />
      </div>

      {/* Conectados ahora */}
      {conectados.length > 0 && (
        <div className="card aud-conectados" style={{ marginBottom: '1rem' }}>
          <div className="card-title" style={{ marginBottom: '.4rem' }}>🟢 Conectados ahora ({conectados.length})</div>
          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
            {conectados.map((c) => (
              <button key={c.user_id} className="btn btn-sm btn-ghost" onClick={() => abrirUsuario({ user_id: c.user_id, nombre: c.nombre, email: c.email })} title={`Desde ${dateTime(c.inicio)} · ${fmtDuracion(c.duracionMin)}`}>
                🟢 {c.nombre} · {fmtDuracion(c.duracionMin)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Conserva el alto mientras carga: antes la página saltaba al llegar los datos. */}
      {loading ? <div className="card aud-cargando"><CargaModulo tipo="tabla" etiqueta={"Cargando…"} /></div> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
            <div className="card">
              <div className="card-title" style={{ marginBottom: '.4rem' }}>⏱ Tiempo conectado por usuario</div>
              <HBarChart data={barsConexion} yFormatter={(n) => fmtDuracion(n)} emptyMessage="Sin sesiones en el período."
                onBarClick={(_p, i) => { const u = porUsuario[i]; if (u) abrirUsuario(u); }} />
              <small className="muted">Toca una barra para ver el detalle del usuario.</small>
            </div>
            <div className="card">
              <div className="card-title" style={{ marginBottom: '.4rem' }}>⚡ Acciones por usuario</div>
              <HBarChart data={barsEventos} color="var(--primary)" emptyMessage="Sin acciones en el período."
                onBarClick={(_p, i) => { const u = evPorUsuario[i]; if (u) abrirUsuario(u); }} />
              <small className="muted">Toca una barra para ver el detalle del usuario.</small>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
            <div className="card">
              <div className="card-title" style={{ marginBottom: '.4rem' }}>📈 Actividad por día</div>
              <LineChart data={lineaDia} color="var(--info)" emptyMessage="Sin actividad en el período." />
            </div>
            <div className="card">
              <div className="card-title" style={{ marginBottom: '.4rem' }}>🧩 Acciones por módulo</div>
              <HBarChart data={barsModulo} color="var(--gold)" emptyMessage="Sin acciones en el período." />
            </div>
          </div>

          {/* Lo que pasó, en orden. El panorama tenía cuatro gráficos de
              CUÁNTO y ninguno de QUÉ: para ver un hecho concreto había que
              entrar a la ficha de alguien y adivinar a quién. */}
          <div className="card" style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem', marginBottom: '.6rem' }}>
              <div className="card-title" style={{ margin: 0 }}>
                🕘 Lo que pasó ({eventosFiltrados.length} acción(es){hayFiltrosActivos ? ' filtradas' : ''})
              </div>
              {eventosFiltrados.length > 0 && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setReporteAbierto(true)}>
                  📊 Extraer reporte de esta consulta
                </button>
              )}
            </div>
            {!eventosFiltrados.length ? (
              <p className="muted" style={{ margin: 0 }}>Sin acciones registradas para los filtros aplicados.</p>
            ) : (
              <>
                {agruparPorDia(eventosFiltrados).slice(0, hayFiltrosActivos ? 50 : diasVisibles).map(({ dia, eventos: evs }) => {
                  const expandido = hayFiltrosActivos || !!diasExpandidos[dia];
                  const visibles = expandido ? evs : evs.slice(0, EVENTOS_POR_DIA);
                  return (
                    <div key={dia} className="aud-dia">
                      <div className="aud-dia-head">
                        {diaLegible(dia)} <span className="aud-dia-n">· {evs.length} acción(es)</span>
                      </div>
                      <ol className="aud-riel">
                        {visibles.map((e) => (
                          <EventoFila
                            key={e.id}
                            e={e}
                            conQuien
                            onAbrirUsuario={e.user_id ? () => abrirUsuario({ user_id: e.user_id!, nombre: e.nombre || e.email || 'Usuario', email: e.email || '' }) : undefined}
                          />
                        ))}
                      </ol>
                      {!expandido && evs.length > EVENTOS_POR_DIA && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          style={{ marginLeft: '1.35rem', marginTop: '.25rem' }}
                          onClick={() => setDiasExpandidos((prev) => ({ ...prev, [dia]: true }))}
                        >
                          Ver todas las acciones del día ({evs.length})
                        </button>
                      )}
                    </div>
                  );
                })}
                {!hayFiltrosActivos && agruparPorDia(eventosFiltrados).length > diasVisibles && (
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDiasVisibles((n) => n + 5)}>
                    Ver días anteriores
                  </button>
                )}
              </>
            )}
          </div>

          {/* Las personas del período. Eran una tabla de 7 columnas donde
              cada quien era una fila de cifras sueltas; son las mismas
              personas del Directorio de Usuarios, así que se leen igual. */}
          <div className="card">
            <div className="card-title" style={{ marginBottom: '.6rem' }}>Usuarios en el período</div>
            {porUsuario.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>Sin sesiones en el período.</p>
            ) : (
              <div className="aud-personas">
                {(() => {
                  const gente = porUsuarioConEventos(porUsuario, evPorUsuario);
                  // Para la barra: cuánto pesa cada quien respecto del que más tiempo estuvo.
                  const tope = Math.max(1, ...gente.map((g) => g.totalMin));
                  return gente.map((u) => {
                    const acciones = evCountByUser.get(u.user_id) ?? 0;
                    return (
                      <button
                        key={u.user_id}
                        type="button"
                        className={`aud-persona${u.conectado ? ' conectado' : ''}`}
                        onClick={() => abrirUsuario(u)}
                        title={`Ver el detalle de ${u.nombre}`}
                      >
                        <span className="aud-persona-head">
                          <Iniciales nombre={u.nombre} respaldo={u.email} color={u.conectado ? 'var(--success)' : undefined} />
                          <span className="aud-persona-datos">
                            <span className="aud-persona-nombre">{u.nombre}</span>
                            <span className="aud-persona-correo">{u.email}</span>
                          </span>
                          {u.conectado && <span className="badge success">● Conectado</span>}
                        </span>

                        <span className="aud-cifras">
                          <span className="aud-cifra fuerte">
                            <span className="aud-cifra-valor">{fmtDuracion(u.totalMin)}</span>
                            <span className="aud-cifra-label">Conectado</span>
                          </span>
                          <span className="aud-cifra">
                            <span className="aud-cifra-valor">{u.sesiones}</span>
                            <span className="aud-cifra-label">Sesiones</span>
                          </span>
                          <span className="aud-cifra">
                            <span className="aud-cifra-valor">{acciones}</span>
                            <span className="aud-cifra-label">Acciones</span>
                          </span>
                        </span>

                        <span className="aud-peso" role="img" aria-label={`${fmtDuracion(u.totalMin)} conectado en el período`}>
                          <i style={{ width: `${Math.round((u.totalMin / tope) * 100)}%` }} />
                        </span>
                      </button>
                    );
                  });
                })()}
              </div>
            )}
          </div>
        </>
      )}

      {reporteAbierto && (
        <ReporteDinamicoAuditoriaModal
          eventos={eventos}
          sesiones={sesiones}
          rangoLabel={rangoTexto(d, h)}
          usuariosIniciales={usuariosFiltro}
          modulosIniciales={modulosFiltro}
          accionesIniciales={accionesFiltro}
          textoInicial={textoFiltro}
          onClose={() => setReporteAbierto(false)}
        />
      )}
    </div>
  );
}

/* ─────────── Subcomponentes ─────────── */
/* El período es un control segmentado, no cinco botones sueltos — y ahora
   dice que lo es. Mismos cinco valores y mismas fechas de siempre. */
function RangoSelector({ rango, setRango, desde, hasta, setDesde, setHasta }: {
  rango: Rango; setRango: (r: Rango) => void; desde: string; hasta: string; setDesde: (s: string) => void; setHasta: (s: string) => void;
}) {
  return (
    <div className="aud-periodo">
      <span className="aud-periodo-label" id="aud-periodo-lbl">Período</span>
      <div className="view-toggle" role="tablist" aria-labelledby="aud-periodo-lbl">
        {([['hoy', 'Hoy'], ['7', 'Últimos 7 días'], ['mes', 'Este mes'], ['todo', 'Todo'], ['rango', 'Rango…']] as const).map(([v, t]) => (
          <button
            key={v} type="button" role="tab"
            aria-selected={rango === v}
            className={rango === v ? 'active' : ''}
            onClick={() => setRango(v)}
          >
            {t}
          </button>
        ))}
      </div>
      {rango === 'rango' && (
        <>
          <input className="input" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} aria-label="Desde" />
          <input className="input" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} aria-label="Hasta" />
        </>
      )}
    </div>
  );
}

/* La tarjeta del sistema (.kpi), no una propia. */
function BarraFiltrosAuditoria({
  mostrarUsuarios,
  opcionesUsuarios,
  usuariosSel,
  onUsuariosChange,
  opcionesModulos,
  modulosSel,
  onModulosChange,
  accionesSel,
  onToggleAccion,
  texto,
  onTextoChange,
  onLimpiar,
}: {
  mostrarUsuarios: boolean;
  opcionesUsuarios: string[];
  usuariosSel: string[];
  onUsuariosChange: (v: string[]) => void;
  opcionesModulos: string[];
  modulosSel: string[];
  onModulosChange: (v: string[]) => void;
  accionesSel: AccionAuditoria[];
  onToggleAccion: (acc: AccionAuditoria) => void;
  texto: string;
  onTextoChange: (v: string) => void;
  onLimpiar: () => void;
}) {
  const hay = usuariosSel.length > 0 || modulosSel.length > 0 || accionesSel.length > 0 || texto.trim().length > 0;
  return (
    <div className="card aud-filtros">
      <div className="aud-filtros-grid">
        {mostrarUsuarios && (
          <div className="form-row" style={{ margin: 0 }}>
            <label>Filtrar por usuario(s)</label>
            <SearchMultiSelect
              options={opcionesUsuarios}
              selected={usuariosSel}
              onChange={onUsuariosChange}
              placeholder="Todos los usuarios…"
            />
          </div>
        )}
        <div className="form-row" style={{ margin: 0 }}>
          <label>Filtrar por módulo(s)</label>
          <SearchMultiSelect
            options={opcionesModulos}
            selected={modulosSel}
            onChange={onModulosChange}
            placeholder="Todos los módulos…"
          />
        </div>
        <div className="form-row" style={{ margin: 0 }}>
          <label>Buscar texto / referencia</label>
          <input
            type="search"
            className="input"
            placeholder="Código, proveedor, campo modificado…"
            value={texto}
            onChange={(e) => onTextoChange(e.target.value)}
          />
        </div>
      </div>
      <div className="aud-filtros-acciones">
        <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="aud-periodo-label">Tipo de acción:</span>
          {([
            ['insert', '🟢 Creó'],
            ['update', '🟡 Editó'],
            ['delete', '🔴 Eliminó'],
          ] as const).map(([acc, lbl]) => {
            const activo = accionesSel.includes(acc);
            return (
              <button
                key={acc}
                type="button"
                className={`btn btn-sm ${activo ? 'btn-primary' : 'btn-ghost'}`}
                aria-pressed={activo}
                onClick={() => onToggleAccion(acc)}
              >
                {lbl}
              </button>
            );
          })}
        </div>
        {hay && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={onLimpiar}>
            ✖ Limpiar filtros
          </button>
        )}
      </div>
    </div>
  );
}

function Kpi({ titulo, valor, nota, destacado }: { titulo: string; valor: string; nota: string; destacado?: boolean }) {
  return (
    <div className={`kpi${destacado ? ' destacado' : ''}`}>
      <div className="label">{titulo}</div>
      <div className="value">{valor}</div>
      {nota && <div className="delta neutro">{nota}</div>}
    </div>
  );
}

const TOPE_CAMPOS = 6;
/** Cuántas acciones de cada día se listan en el panorama. */
const EVENTOS_POR_DIA = 8;

const ACCION_BADGE_LBL: Record<AccionAuditoria, string> = {
  insert: 'Creó',
  update: 'Editó',
  delete: 'Eliminó',
};

function EventoFila({ e, conQuien = false, onAbrirUsuario }: { e: AuditoriaEvento; conQuien?: boolean; onAbrirUsuario?: () => void }) {
  const d = describirEvento(e);
  const [todo, setTodo] = useState(false);
  const hora = new Date(e.at).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });
  const sobran = d.detalle.length - TOPE_CAMPOS;
  const campos = todo ? d.detalle : d.detalle.slice(0, TOPE_CAMPOS);
  return (
    <li className="aud-evento">
      <span className="aud-evento-icono" aria-hidden="true">{d.icono}</span>
      <div className="aud-evento-cuerpo">
        <div className="aud-evento-titulo">
          {d.titulo}
          {conQuien && (e.nombre || e.email) && (
            <>
              {' · '}
              {onAbrirUsuario ? (
                <button type="button" className="aud-evento-quien-btn" onClick={onAbrirUsuario} title="Ver detalle completo de este usuario">
                  {e.nombre || e.email}
                </button>
              ) : (
                <span className="aud-evento-quien">{e.nombre || e.email}</span>
              )}
            </>
          )}
        </div>
        <div className="aud-evento-marcas">
          <span className={`aud-accion-badge ${e.accion}`}>{ACCION_BADGE_LBL[e.accion]}</span>
          <span className="aud-modulo">{d.modulo}</span>
          {d.referencia && (
            <span className="aud-ref" title="Identificador interno del registro">{d.referencia}</span>
          )}
        </div>
        {d.detalle.length > 0 && (
          <div className="aud-evento-detalle mono">
            {campos.join(' · ')}
            {/* Antes decía «(+3)» y ahí moría: ahora se abre. */}
            {sobran > 0 && (
              <button type="button" className="aud-evento-mas" aria-expanded={todo} onClick={() => setTodo((v) => !v)}>
                {todo ? 'ver menos' : `+${sobran} más`}
              </button>
            )}
          </div>
        )}
      </div>
      <span className="aud-evento-hora mono">{hora}</span>
    </li>
  );
}

/* ─────────── helpers ─────────── */
function conexPorDiaChart(rows: { dia: string; min: number }[]): ChartPoint[] {
  return rows.map((r) => ({ label: r.dia.slice(5), value: r.min, tooltip: `${diaLegible(r.dia)}: ${fmtDuracion(r.min)}` }));
}
function diaLegible(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
function rangoTexto(d: string | null, h: string | null): string {
  if (d && h) return d === h ? `Día ${diaLegible(d)}` : `${diaLegible(d)} — ${diaLegible(h)}`;
  return 'Todo el período';
}
/** Merge de tiempo (sesiones) + eventos por usuario, para que aparezcan también
 *  usuarios que actuaron aunque su sesión no esté en el corte. */
function porUsuarioConEventos(porUsuario: UsuarioActividad[], evPorUsuario: { user_id: string; nombre: string; email: string; eventos: number }[]): UsuarioActividad[] {
  const m = new Map<string, UsuarioActividad>();
  porUsuario.forEach((u) => m.set(u.user_id, u));
  for (const ev of evPorUsuario) {
    if (ev.user_id === '—sistema—') continue;
    if (!m.has(ev.user_id)) {
      m.set(ev.user_id, { user_id: ev.user_id, nombre: ev.nombre, email: ev.email, sesiones: 0, totalMin: 0, conectado: false, ultimaActividad: '' });
    }
  }
  return Array.from(m.values()).sort((a, b) => b.totalMin - a.totalMin);
}
