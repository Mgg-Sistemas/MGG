/* ============================================================
   Mineral Group Guayana · UI y Hook de Recordatorio de Jornada
   - Botón unificado: "📲 Reporte del día" (con realce de contorno
     cuando el aviso está activo y no se ha enviado hoy).
   - Banner superior para usuarios destinatarios del módulo
     (4:00 PM y 4:30 PM Lun–Sáb por defecto, hora Venezuela).
   - Modal de configuración/pruebas de horario, Push nativo y
     selección dinámica de departamentos por módulo.
   ============================================================ */
import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { notify } from '@/shared/lib/notify';
import { useRealtime } from '@/shared/lib/useRealtime';
import { activarNotificaciones, estadoPermisoNotif, emitirWebPush, type ModuloNotifKey } from '@/shared/lib/webpush';
import {
  CONFIG_DEFECTO_JORNADA,
  DESTINATARIOS_DEFECTO_JORNADA,
  EVENTO_RECORDATORIO_JORNADA,
  esDestinatarioReporteJornada,
  evaluarRecordatorioJornada,
  formatearHora12,
  guardarConfigRecordatorio,
  guardarEstadoDia,
  instanteEnCaracas,
  leerConfigRecordatorio,
  leerEstadoDia,
  limpiarEstadoDia,
  normalizarTextoDepto,
  puedeConfigurarRecordatorioJornada,
  type ConfigDestinatariosModulo,
  type ConfigRecordatorioJornada,
  type MapaDestinatariosJornada,
  type ModuloReporteDiario,
} from '@/shared/lib/recordatorioJornada';
import { cargarDestinatariosJornada, guardarDestinatariosModulo } from '@/shared/lib/recordatorioJornada.repo';
import { getDepartamentos, listUsuarios } from '@/modules/usuarios/usuarios.repository';
import './whatsappEjecutivoModal.css';

const LABEL_MODULO: Record<ModuloReporteDiario, { titulo: string; link: string; notifModulo: ModuloNotifKey }> = {
  retenciones: { titulo: 'Retenciones', link: '#/app/retenciones', notifModulo: 'retenciones' },
  administracion: { titulo: 'Administración', link: '#/app/administracion', notifModulo: 'administracion' },
  acopio: { titulo: 'Centros de Costo / Acopio', link: '#/app/acopio', notifModulo: 'acopio' },
};

export interface EstadoHookRecordatorio {
  habilitadoAviso: boolean;
  avisoActivo: boolean;
  mostrarBanner: boolean;
  hitoAlcanzado: 0 | 1 | 2;
  config: ConfigRecordatorioJornada;
  destinatariosModulo: ConfigDestinatariosModulo;
  puedeConfigurar: boolean;
  puedeEditarDestinatarios: boolean;
  actualizarConfig: (next: ConfigRecordatorioJornada, opts?: { reiniciarEstadoHoy?: boolean }) => void;
  guardarDestinatarios: (next: ConfigDestinatariosModulo, actorEmail?: string | null) => Promise<void>;
  marcarEnviado: () => void;
  posponerBannerHoy: () => void;
  probarAvisoPush: () => Promise<void>;
  reiniciarHoy: () => void;
}

export function useRecordatorioJornada({
  modulo,
  tieneEscritura,
  isAdmin = false,
  departamento = null,
  esDemo = false,
}: {
  modulo: ModuloReporteDiario;
  tieneEscritura: boolean;
  isAdmin?: boolean;
  departamento?: string | null;
  esDemo?: boolean;
}): EstadoHookRecordatorio {
  const [config, setConfig] = useState<ConfigRecordatorioJornada>(() => leerConfigRecordatorio(modulo));
  const [mapaDest, setMapaDest] = useState<MapaDestinatariosJornada>(() => DESTINATARIOS_DEFECTO_JORNADA);
  const [, setTick] = useState(0);

  const recargarTick = useCallback(() => setTick((t) => t + 1), []);

  const recargarDestinatarios = useCallback(async () => {
    if (esDemo) return;
    const m = await cargarDestinatariosJornada();
    setMapaDest(m);
  }, [esDemo]);

  useEffect(() => {
    setConfig(leerConfigRecordatorio(modulo));
  }, [modulo]);

  useEffect(() => {
    void recargarDestinatarios();
  }, [recargarDestinatarios]);

  useRealtime(['config', 'usuarios'], () => {
    void recargarDestinatarios();
  }, { enabled: !esDemo });

  const habilitado = esDemo
    ? tieneEscritura
    : esDestinatarioReporteJornada({
        modulo,
        tieneEscritura,
        isAdmin,
        departamento,
        destinatarios: mapaDest,
      });

  useEffect(() => {
    const syncLocal = () => {
      setConfig(leerConfigRecordatorio(modulo));
      recargarTick();
    };
    const onEvento = (e: Event) => {
      const det = (e as CustomEvent<{ modulo?: ModuloReporteDiario }>).detail;
      if (!det?.modulo || det.modulo === modulo) syncLocal();
    };
    window.addEventListener(EVENTO_RECORDATORIO_JORNADA, onEvento);
    window.addEventListener('storage', syncLocal);
    return () => {
      window.removeEventListener(EVENTO_RECORDATORIO_JORNADA, onEvento);
      window.removeEventListener('storage', syncLocal);
    };
  }, [modulo, recargarTick]);

  useEffect(() => {
    if (!habilitado) return;
    const id = window.setInterval(recargarTick, 2_000);
    const onFocus = () => recargarTick();
    const onVis = () => recargarTick();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [habilitado, recargarTick]);

  const ahora = new Date();
  const { fechaVe } = instanteEnCaracas(ahora);
  const estadoDia = leerEstadoDia(modulo, fechaVe);
  const evalRec = habilitado
    ? evaluarRecordatorioJornada(ahora, config, estadoDia)
    : {
        fechaVe,
        diaSemana: 1,
        minutosActuales: 0,
        esDiaHabil: false,
        hitoAlcanzado: 0 as const,
        avisoActivo: false,
        mostrarBanner: false,
        hitoANotificar: null,
      };

  // Emitir Push + toast local solo para el destinatario de este módulo cuando llega el hito
  useEffect(() => {
    if (!habilitado || !evalRec.hitoANotificar) return;
    const hito = evalRec.hitoANotificar;
    const actual = leerEstadoDia(modulo, evalRec.fechaVe);
    if (actual.enviado) return;
    if ((hito === 1 && actual.hito1Notificado) || (hito === 2 && actual.hito2Notificado)) return;

    const next = {
      ...actual,
      hito1Notificado: actual.hito1Notificado || hito >= 1,
      hito2Notificado: actual.hito2Notificado || hito === 2,
    };
    guardarEstadoDia(modulo, evalRec.fechaVe, next);

    const meta = LABEL_MODULO[modulo];
    const horaTexto = hito === 2 ? formatearHora12(config.hora2) : formatearHora12(config.hora1);
    const titulo = `📲 ${meta.titulo} · Reporte del día (${horaTexto})`;
    const detalle = hito === 2
      ? 'Segundo recordatorio: recuerda enviar el reporte diario al grupo antes de finalizar la jornada.'
      : 'Casi termina la jornada: recuerda generar y enviar el reporte del día al grupo de WhatsApp.';

    notify(titulo, 'warning', {
      persist: false,
      push: true,
      modulo: meta.notifModulo,
      link: meta.link,
      dedup_key: `jornada:${modulo}:${evalRec.fechaVe}:h${hito}`,
      detail: detalle,
    });
    setTick((t) => t + 1);
  }, [habilitado, evalRec.hitoANotificar, evalRec.fechaVe, modulo, config.hora1, config.hora2]);

  const actualizarConfig = useCallback((next: ConfigRecordatorioJornada, opts?: { reiniciarEstadoHoy?: boolean }) => {
    guardarConfigRecordatorio(modulo, next);
    if (opts?.reiniciarEstadoHoy) {
      const f = instanteEnCaracas(new Date()).fechaVe;
      limpiarEstadoDia(modulo, f);
    }
    setConfig(next);
    setTick((t) => t + 1);
  }, [modulo]);

  const guardarDestinatarios = useCallback(async (next: ConfigDestinatariosModulo, actorEmail?: string | null) => {
    const actualizado = await guardarDestinatariosModulo(modulo, next, actorEmail);
    setMapaDest(actualizado);
    setTick((t) => t + 1);
  }, [modulo]);

  const marcarEnviado = useCallback(() => {
    const f = instanteEnCaracas(new Date()).fechaVe;
    const actual = leerEstadoDia(modulo, f);
    guardarEstadoDia(modulo, f, { ...actual, enviado: true, hito1Notificado: true, hito2Notificado: true });
    setTick((t) => t + 1);
  }, [modulo]);

  const posponerBannerHoy = useCallback(() => {
    const f = instanteEnCaracas(new Date()).fechaVe;
    const actual = leerEstadoDia(modulo, f);
    const hito = evalRec.hitoAlcanzado === 2 ? 2 : 1;
    guardarEstadoDia(modulo, f, { ...actual, pospuestoHito: hito });
    setTick((t) => t + 1);
  }, [modulo, evalRec.hitoAlcanzado]);

  const reiniciarHoy = useCallback(() => {
    const f = instanteEnCaracas(new Date()).fechaVe;
    limpiarEstadoDia(modulo, f);
    setTick((t) => t + 1);
  }, [modulo]);

  const probarAvisoPush = useCallback(async () => {
    const f = instanteEnCaracas(new Date()).fechaVe;
    limpiarEstadoDia(modulo, f);

    if (estadoPermisoNotif() === 'default') {
      const res = await activarNotificaciones();
      if (!res.ok && res.motivo) toast(res.motivo, 'info');
    }

    const meta = LABEL_MODULO[modulo];
    const okPush = await emitirWebPush({
      titulo: `📲 Prueba · Reporte del día (${meta.titulo})`,
      cuerpo: 'Así se verá y sonará el recordatorio de fin de jornada antes de salir.',
      url: meta.link,
      modulo: meta.notifModulo,
      tag: `mgg-prueba-jornada-${modulo}`,
      vibrar: true,
    });

    toast(
      okPush
        ? 'Aviso de prueba activado y notificación Push enviada.'
        : 'Aviso visual activado en pantalla (permiso Push del navegador no concedido o no soportado).',
      okPush ? 'success' : 'info',
    );
    setTick((t) => t + 1);
  }, [modulo]);

  return {
    habilitadoAviso: habilitado,
    avisoActivo: evalRec.avisoActivo,
    mostrarBanner: evalRec.mostrarBanner,
    hitoAlcanzado: evalRec.hitoAlcanzado,
    config,
    destinatariosModulo: mapaDest[modulo] ?? DESTINATARIOS_DEFECTO_JORNADA[modulo],
    puedeConfigurar: !esDemo && puedeConfigurarRecordatorioJornada({ isAdmin, departamento }),
    puedeEditarDestinatarios: isAdmin && !esDemo,
    actualizarConfig,
    guardarDestinatarios,
    marcarEnviado,
    posponerBannerHoy,
    probarAvisoPush,
    reiniciarHoy,
  };
}

export function BotonReporteDia({
  avisoActivo,
  onClick,
  onConfigClick,
  sizeClass = '',
}: {
  avisoActivo: boolean;
  onClick: () => void;
  onConfigClick?: () => void;
  sizeClass?: '' | 'btn-sm' | 'btn-xs';
}) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.25rem' }}>
      <button
        type="button"
        className={`btn btn-ghost ${sizeClass} btn-reporte-dia ${avisoActivo ? 'aviso-activo' : ''}`.trim()}
        onClick={onClick}
        title={
          avisoActivo
            ? 'Recordatorio de cierre de jornada activo: genera y envía el reporte del día'
            : 'Generar Reporte del día para WhatsApp'
        }
      >
        <span>📲 Reporte del día</span>
        {avisoActivo && <span className="btn-reporte-dia-dot" aria-hidden="true" />}
      </button>
      {onConfigClick && (
        <button
          type="button"
          className={`btn btn-ghost ${sizeClass}`.trim()}
          onClick={onConfigClick}
          title="Configurar hora, departamentos y probar aviso Push de fin de jornada"
          aria-label="Configurar aviso de reporte diario"
        >
          ⚙
        </button>
      )}
    </span>
  );
}

export function BannerRecordatorioJornada({
  moduloLabel,
  rec,
  onAbrirReporte,
  onAbrirConfig,
}: {
  moduloLabel: string;
  rec: EstadoHookRecordatorio;
  onAbrirReporte: () => void;
  onAbrirConfig?: () => void;
}) {
  if (!rec.mostrarBanner) return null;
  const esSegundo = rec.hitoAlcanzado === 2;
  const horaLabel = esSegundo ? formatearHora12(rec.config.hora2) : formatearHora12(rec.config.hora1);

  return (
    <div className="banner-jornada" role="status">
      <div className="banner-jornada-txt">
        <span style={{ fontSize: '1.15rem' }} aria-hidden="true">{esSegundo ? '⏰' : '🔔'}</span>
        <div>
          <strong>{esSegundo ? 'Segundo aviso de jornada' : 'Recordatorio de fin de jornada'} ({horaLabel})</strong>
          {' · '}
          <span className="muted">
            No olvides enviar el <strong>📲 Reporte del día</strong> de {moduloLabel} al grupo de WhatsApp antes de finalizar la jornada.
          </span>
        </div>
      </div>
      <div className="banner-jornada-actions">
        <button type="button" className="btn btn-sm btn-wsp" onClick={onAbrirReporte}>
          📲 Reporte del día
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={rec.marcarEnviado}>
          ✓ Ya envié el reporte
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={rec.posponerBannerHoy} title="Ocultar aviso hasta el próximo hito">
          Ocultar
        </button>
        {onAbrirConfig && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={onAbrirConfig} title="Configurar y probar aviso">
            ⚙
          </button>
        )}
      </div>
    </div>
  );
}

export function ConfigRecordatorioJornadaModal({
  modulo,
  rec,
  onClose,
}: {
  modulo: ModuloReporteDiario;
  rec: EstadoHookRecordatorio;
  onClose: () => void;
}) {
  const [hora1, setHora1] = useState(rec.config.hora1);
  const [hora2, setHora2] = useState(rec.config.hora2);
  const [incluirDomingo, setIncluirDomingo] = useState(rec.config.incluirDomingo);
  const [probando, setProbando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const [deptosDisponibles, setDeptosDisponibles] = useState<string[]>([]);
  const [deptosSel, setDeptosSel] = useState<string[]>(rec.destinatariosModulo.departamentos);
  const [incluirAdmins, setIncluirAdmins] = useState(rec.destinatariosModulo.incluirAdmins);

  const [permisoPush, setPermisoPush] = useState(() => estadoPermisoNotif());
  const fechaHoy = instanteEnCaracas(new Date()).fechaVe;
  const estadoHoy = leerEstadoDia(modulo, fechaHoy);

  useEffect(() => {
    setDeptosSel(rec.destinatariosModulo.departamentos);
    setIncluirAdmins(rec.destinatariosModulo.incluirAdmins);
  }, [rec.destinatariosModulo]);

  useEffect(() => {
    if (!rec.puedeEditarDestinatarios) return;
    let cancel = false;
    void (async () => {
      try {
        const usrs = await listUsuarios().catch(() => []);
        const lista = await getDepartamentos(usrs);
        if (!cancel) setDeptosDisponibles(lista);
      } catch { /* ignore */ }
    })();
    return () => { cancel = true; };
  }, [rec.puedeEditarDestinatarios]);

  const todosDeptos = Array.from(new Set([...deptosDisponibles, ...deptosSel])).sort((a, b) => a.localeCompare(b, 'es-VE'));

  function toggleDepto(d: string) {
    const dNorm = normalizarTextoDepto(d);
    setDeptosSel((prev) => {
      const existe = prev.some((x) => normalizarTextoDepto(x) === dNorm);
      if (existe) return prev.filter((x) => normalizarTextoDepto(x) !== dNorm);
      return [...prev, d];
    });
  }

  async function guardar() {
    setGuardando(true);
    try {
      const cambioHorario = hora1 !== rec.config.hora1 || hora2 !== rec.config.hora2 || incluirDomingo !== rec.config.incluirDomingo;
      rec.actualizarConfig({ hora1, hora2, incluirDomingo }, { reiniciarEstadoHoy: cambioHorario || estadoHoy.enviado });

      if (rec.puedeEditarDestinatarios) {
        await rec.guardarDestinatarios({ departamentos: deptosSel, incluirAdmins });
      }

      toast(
        cambioHorario || estadoHoy.enviado
          ? 'Configuración guardada y aviso de hoy reactivado'
          : 'Configuración de recordatorio guardada',
        'success',
      );
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo guardar la configuración de destinatarios.', 'error');
    } finally {
      setGuardando(false);
    }
  }

  function restaurar() {
    setHora1(CONFIG_DEFECTO_JORNADA.hora1);
    setHora2(CONFIG_DEFECTO_JORNADA.hora2);
    setIncluirDomingo(CONFIG_DEFECTO_JORNADA.incluirDomingo);
    rec.actualizarConfig({ ...CONFIG_DEFECTO_JORNADA }, { reiniciarEstadoHoy: true });
    toast('Horario restaurado (4:00 p. m. y 4:30 p. m., Lun–Sáb)', 'info');
  }

  async function activarPermisoPush() {
    const res = await activarNotificaciones();
    setPermisoPush(estadoPermisoNotif());
    if (res.ok) toast('Notificaciones Push activadas en este navegador', 'success');
    else if (res.motivo) toast(res.motivo, 'warning');
  }

  async function probarAhora() {
    setProbando(true);
    try {
      const inst = instanteEnCaracas(new Date());
      const minAhora = Math.max(0, inst.minutosActuales - 1);
      const hh = String(Math.floor(minAhora / 60)).padStart(2, '0');
      const mm = String(minAhora % 60).padStart(2, '0');
      const horaPrueba = `${hh}:${mm}`;
      setHora1(horaPrueba);
      setIncluirDomingo(true);
      rec.actualizarConfig({ hora1: horaPrueba, hora2, incluirDomingo: true }, { reiniciarEstadoHoy: true });
      await rec.probarAvisoPush();
      setPermisoPush(estadoPermisoNotif());
    } finally {
      setProbando(false);
    }
  }

  const resumenDestinatarios = [
    ...(deptosSel.length ? deptosSel : ['Ningún departamento']),
    ...(incluirAdmins ? ['Administradores'] : []),
  ].join(' · ');

  return (
    <Modal
      title={`⚙ Aviso de Reporte Diario · ${LABEL_MODULO[modulo].titulo}`}
      compact
      style={{ maxWidth: 560, width: '95vw' }}
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: '.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={restaurar}>
            Restaurar 4:00 / 4:30 p. m.
          </button>
          <div style={{ display: 'flex', gap: '.4rem' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
            <button type="button" className="btn btn-primary" disabled={guardando} onClick={() => void guardar()}>
              {guardando ? 'Guardando…' : 'Guardar configuración'}
            </button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
        <p className="muted" style={{ margin: 0, fontSize: '.83rem' }}>
          Configura los horarios de aviso (hora Venezuela) para recordar el envío del <strong>📲 Reporte del día</strong> y realiza pruebas de banner y notificación Push.
        </p>

        {rec.puedeEditarDestinatarios ? (
          <div className="card" style={{ padding: '.7rem', background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: '.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '.83rem' }}>👥 Departamentos que reciben este aviso (sincronizado en vivo)</strong>
            </div>
            <div className="wsp-empresas-grid">
              {todosDeptos.map((d) => {
                const checked = deptosSel.some((x) => normalizarTextoDepto(x) === normalizarTextoDepto(d));
                return (
                  <label key={d} className={`wsp-emp-chip ${checked ? 'checked' : ''}`}>
                    <input type="checkbox" checked={checked} onChange={() => toggleDepto(d)} />
                    <span>{d}</span>
                  </label>
                );
              })}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.45rem', fontSize: '.8rem', cursor: 'pointer', marginTop: '.15rem' }}>
              <input type="checkbox" checked={incluirAdmins} onChange={(e) => setIncluirAdmins(e.target.checked)} />
              <span>Incluir también a los <strong>Administradores del sistema</strong></span>
            </label>
            <small className="muted" style={{ fontSize: '.74rem' }}>
              Si renombras un departamento en Usuarios, esta regla se actualiza automáticamente.
            </small>
          </div>
        ) : (
          <div className="muted" style={{ fontSize: '.76rem', padding: '.35rem .55rem', borderRadius: 'var(--r-sm)', background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
            👥 Destinatarios actuales del aviso: <strong>{resumenDestinatarios}</strong>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.75rem' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.82rem' }}>
            <span>1er aviso (ideal 4:00 p. m.)</span>
            <input type="time" className="input" value={hora1} onChange={(e) => setHora1(e.target.value)} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.82rem' }}>
            <span>2do aviso (ideal 4:30 p. m.)</span>
            <input type="time" className="input" value={hora2} onChange={(e) => setHora2(e.target.value)} />
          </label>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: '.45rem', fontSize: '.82rem', cursor: 'pointer' }}>
          <input type="checkbox" checked={incluirDomingo} onChange={(e) => setIncluirDomingo(e.target.checked)} />
          <span>Incluir domingos (activar solo para pruebas en domingo)</span>
        </label>

        <div className="card" style={{ padding: '.75rem', background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '.84rem' }}>🧪 Zona de pruebas (aviso + contorno + Push)</strong>
            <div style={{ display: 'flex', gap: '.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="badge" style={{ fontSize: '.72rem' }}>
                Hoy: {rec.avisoActivo ? '🔔 Aviso activo' : estadoHoy.enviado ? '✅ Ya enviado (se reactivará al guardar)' : '⏳ En espera de hora'}
              </span>
              <span className="badge" style={{ fontSize: '.72rem' }}>
                Push: {permisoPush === 'granted' ? '✅ Permitido' : permisoPush === 'denied' ? '⛔ Bloqueado' : permisoPush === 'default' ? '⚠ Sin pedir' : 'No soportado'}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
            {permisoPush === 'default' && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void activarPermisoPush()}>
                🔓 Activar Push en este navegador
              </button>
            )}
            <button type="button" className="btn btn-sm btn-wsp" disabled={probando} onClick={() => void probarAhora()}>
              {probando ? 'Probando…' : '🔔 Probar aviso + Push ahora'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                rec.reiniciarHoy();
                toast('Estado de hoy reiniciado', 'info');
              }}
            >
              ↺ Reiniciar estado de hoy
            </button>
          </div>
          <small className="muted" style={{ fontSize: '.75rem' }}>
            «Probar aviso + Push ahora» ajusta temporalmente el 1er aviso a tu hora actual, muestra el banner, resalta el botón y envía una notificación Push nativa. Al terminar, usa «Restaurar 4:00 / 4:30 p. m.».
          </small>
        </div>
      </div>
    </Modal>
  );
}
