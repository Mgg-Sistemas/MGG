import { EsquemaRespaldo } from './EsquemaRespaldo';
import { EMPRESA_NOMBRE } from '@/shared/lib/empresa';
import { useEffect, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { mensajeError } from '@/shared/lib/errores';
import { dateTime, relTime } from '@/shared/lib/format';
import {
  BACKUP_EMAILS, correosValidos, textoPaso, type AvanceRespaldo,
  descargarRespaldoSql,
  enviarRespaldoPorCorreo,
  obtenerDetalleUltimoRespaldo,
  registrarUltimoRespaldo,
  type DetalleUltimoRespaldo,
} from '@/shared/lib/backup';
import './respaldoModal.css';

export interface RespaldoDataModalProps {
  open: boolean;
  onClose: () => void;
  userEmail?: string | null;
}

export function RespaldoDataModal({ open, onClose, userEmail }: RespaldoDataModalProps) {
  const [avance, setAvance] = useState<AvanceRespaldo | null>(null);
  const [correoNuevo, setCorreoNuevo] = useState('');
  const [correos, setCorreos] = useState<string[]>([]);
  const [ultimo, setUltimo] = useState<DetalleUltimoRespaldo | null>(null);
  const [cargandoInfo, setCargandoInfo] = useState(true);
  const [accion, setAccion] = useState<'descargando' | 'enviando' | null>(null);

  useEffect(() => {
    if (!open) return;
    setCorreos(correosValidos([...BACKUP_EMAILS, userEmail ?? '']));
    setCorreoNuevo('');
    setCargandoInfo(true);
    obtenerDetalleUltimoRespaldo()
      .then((det) => setUltimo(det))
      .catch(() => setUltimo(null))
      .finally(() => setCargandoInfo(false));
  }, [open, userEmail]);

  if (!open) return null;

  const enProgreso = accion !== null;

  async function handleDescargar() {
    if (enProgreso) return;
    setAccion('descargando');
    try {
      const email = userEmail || 'admin';
      await descargarRespaldoSql(email, false, setAvance);
      toast('Respaldo de base de datos descargado (.sql)', 'success');
      const det = await obtenerDetalleUltimoRespaldo();
      setUltimo(det ?? { at: new Date().toISOString(), por: email, automatico: false });
    } catch (e) {
      toast(mensajeError(e, 'No se pudo generar el respaldo'), 'error');
    } finally {
      setAccion(null);
      setAvance(null);
    }
  }

  async function handleEnviarCorreo() {
    if (enProgreso) return;
    setAccion('enviando');
    try {
      const email = userEmail || 'admin';
      const { destinatarios } = await enviarRespaldoPorCorreo(email, false, correos, setAvance);
      toast(`Respaldo comprimido (.zip) enviado a: ${destinatarios.join(', ')}`, 'success');
      const det = await obtenerDetalleUltimoRespaldo();
      setUltimo(det ?? { at: new Date().toISOString(), por: email, automatico: false });
    } catch (e) {
      toast(mensajeError(e, 'No se pudo enviar el respaldo a la bóveda'), 'error');
    } finally {
      setAccion(null);
      setAvance(null);
    }
  }

  function agregarCorreo() {
    const nuevo = correoNuevo.trim().toLowerCase();
    if (!correosValidos([nuevo]).length) { toast('Ingresa un correo válido', 'error'); return; }
    if (correos.some((c) => c.toLowerCase() === nuevo)) { toast('El correo ya está en la lista', 'warning'); return; }
    setCorreos((v) => [...v, nuevo]);
    setCorreoNuevo('');
  }

  async function handleRegistrarManual() {
    const email = userEmail || 'admin';
    const reg = await registrarUltimoRespaldo(email, false);
    setUltimo(reg);
    toast('Fecha de último respaldo actualizada a hoy', 'success');
  }

  // Cálculo de salud del respaldo (días transcurridos)
  const diasTranscurridos = ultimo?.at
    ? Math.max(0, Math.floor((Date.now() - new Date(ultimo.at).getTime()) / (1000 * 60 * 60 * 24)))
    : null;

  let saludBadgeClass = 'badge badge-warning';
  let saludBadgeTexto = 'Sin registro previo';
  if (diasTranscurridos !== null) {
    if (diasTranscurridos <= 7) {
      saludBadgeClass = 'badge badge-success';
      saludBadgeTexto = `Al día (${diasTranscurridos === 0 ? 'hoy' : `hace ${diasTranscurridos}d`})`;
    } else if (diasTranscurridos <= 25) {
      saludBadgeClass = 'badge badge-info';
      saludBadgeTexto = `Vigente (hace ${diasTranscurridos}d)`;
    } else {
      saludBadgeClass = 'badge badge-warning';
      saludBadgeTexto = `Próximo a ciclo (hace ${diasTranscurridos}d)`;
    }
  }

  return (
    <Modal
      title="Seguridad y Respaldo de Datos"
      size="lg"
      compact={false}
      onClose={() => { if (!enProgreso) onClose(); }}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '1rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '.76rem', color: 'var(--text-dim)' }}>
            🔒 Proceso transaccional verificado · Privilegios SECURITY DEFINER
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            disabled={enProgreso}
          >
            Cerrar
          </button>
        </div>
      }
    >
      <div className="respaldo-modal-wrap">
        {/* Encabezado ejecutivo */}
        <div className="respaldo-header">
          <div className="respaldo-header-icon" aria-hidden="true">
            💾
          </div>
          <div className="respaldo-header-text">
            <h3>Copia de Seguridad de Base de Datos</h3>
            <p>
              Genera una instantánea completa de la base de datos de <strong>{EMPRESA_NOMBRE}</strong> incluyendo catálogos, existencias, compras, tesorería, maquinaria y auditoría.
            </p>
          </div>
        </div>

        {/* Banner de estado y ciclo automático */}
        <div className="respaldo-salud-card">
          <div className="respaldo-salud-info">
            <div className="respaldo-salud-icon" aria-hidden="true">
              {diasTranscurridos !== null && diasTranscurridos <= 7 ? '🛡️' : '⏱️'}
            </div>
            <div className="respaldo-salud-text">
              <span className="respaldo-salud-title">
                {cargandoInfo
                  ? 'Verificando estado de respaldos…'
                  : ultimo
                  ? `Último respaldo: ${dateTime(ultimo.at)} (${relTime(ultimo.at)})`
                  : 'No hay registro de respaldos recientes'}
              </span>
              <span className="respaldo-salud-sub">
                {ultimo?.por ? `Ejecutado por ${ultimo.por} · ` : ''}
                {ultimo?.automatico ? 'Generado por ciclo automático de 30 días' : 'Generación manual'}
              </span>
            </div>
          </div>
          <div className="respaldo-salud-actions">
            <span className={saludBadgeClass}>
              {saludBadgeTexto}
            </span>
            <button
              type="button"
              className="respaldo-sync-btn"
              onClick={() => void handleRegistrarManual()}
              title="Si ya hiciste un respaldo manual o externo recientemente, pulsa para actualizar la fecha registrada"
            >
              ↻ Registrar hecho hoy
            </button>
          </div>
        </div>

        {/* Tarjetas duales de acción */}
        <div className="respaldo-grid">
          {/* Opción 1: Descarga Local .SQL */}
          <div className={`respaldo-card ${enProgreso ? 'disabled' : ''}`}>
            <div>
              <div className="respaldo-card-top">
                <div className="respaldo-card-icon" style={{ color: 'var(--gold)', borderColor: 'rgba(255,213,74,0.2)' }}>
                  💾
                </div>
                <div>
                  <div className="respaldo-card-title">Descarga Local Directa</div>
                  <p className="respaldo-card-desc">
                    Genera el volcado estructurado en formato <strong>.SQL</strong> sin compresión y lo descarga inmediatamente a tu equipo.
                  </p>
                </div>
              </div>

              <div className="respaldo-card-badges">
                <span className="respaldo-tag">📄 Archivo .sql</span>
                <span className="respaldo-tag">⚡ Descarga directa</span>
                <span className="respaldo-tag">UTF-8</span>
              </div>
            </div>

            <div className="respaldo-card-action">
              <button
                type="button"
                className="btn btn-ghost"
                style={{ border: '1px solid var(--border)', background: 'var(--surface-3)' }}
                onClick={() => void handleDescargar()}
                disabled={enProgreso}
              >
                {accion === 'descargando' ? 'Generando volcado…' : '↓ Descargar archivo .sql'}
              </button>
            </div>
          </div>

          {/* Opción 2: Envío Seguro a Bóveda */}
          <div className={`respaldo-card ${enProgreso ? 'disabled' : ''}`}>
            <div>
              <div className="respaldo-card-top">
                <div className="respaldo-card-icon" style={{ color: 'var(--primary)', borderColor: 'rgba(255,138,0,0.25)' }}>
                  ✉️
                </div>
                <div>
                  <div className="respaldo-card-title">Custodia en Bóveda por Correo</div>
                  <p className="respaldo-card-desc">
                    Comprime el volcado a formato <strong>.ZIP</strong> de alta eficiencia (~10x) y lo despacha de forma cifrada a los buzones oficiales:
                  </p>
                </div>
              </div>

              <div className="respaldo-card-emails">
                {correos.map((email) => (
                  <span key={email} className="respaldo-email-chip" title="Destinatario del respaldo">
                    <span style={{ color: 'var(--primary)' }}>●</span> {email}
                    <button type="button" className="btn btn-xs btn-ghost" disabled={enProgreso}
                      aria-label={'Quitar ' + email} onClick={() => setCorreos((v) => v.filter((c) => c !== email))}>✕</button>
                  </span>
                ))}
              </div>

              <div className="esquema-acciones">
                <input className="input" type="email" aria-label="Otro destinatario" placeholder="Agregar otro correo…"
                  disabled={enProgreso} value={correoNuevo} onChange={(e) => setCorreoNuevo(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarCorreo(); } }} />
                <button type="button" className="btn btn-ghost" onClick={agregarCorreo} disabled={enProgreso || !correoNuevo.trim()}>Añadir</button>
              </div>
              <div className="respaldo-card-badges">
                <span className="respaldo-tag">📦 Archivo .zip</span>
                <span className="respaldo-tag">🔒 Nivel 9 de compresión</span>
                <span className="respaldo-tag">Brevo Edge</span>
              </div>
            </div>

            <div className="respaldo-card-action">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleEnviarCorreo()}
                disabled={enProgreso || !correos.length}
              >
                {accion === 'enviando' ? 'Comprimiendo y enviando…' : '✉ Enviar a Bóveda'}
              </button>
            </div>
          </div>
        </div>

        {/* Indicador de proceso en curso */}
        {enProgreso && (
          <div className="respaldo-progreso">
            <div className="respaldo-progreso-head">
              <span>
                {accion === 'descargando'
                  ? '⚡ Volcando base de datos y preparando script SQL…'
                  : '🔒 Comprimiendo volcado en ZIP y remitiendo por correo seguro…'}
              </span>
              <span>Por favor espera</span>
            </div>
            <div className="respaldo-progreso-bar-bg">
              <div className="respaldo-progreso-bar-fill" />
            </div>
            <p className="respaldo-progreso-hint">
              {avance && <strong>{avance.numero}/{avance.total} · {textoPaso(avance.paso)} {avance.detalle} </strong>}
              Este proceso consulta todas las tablas de Supabase en una transacción atómica segura. No cierres esta ventana.
            </p>
          </div>
        )}

        <EsquemaRespaldo />

        <p className="respaldo-footer-note">
          Nota de custodia: El respaldo de datos está protegido por políticas de control de acceso. Solo usuarios con el permiso <code>respaldo</code> activo en la matriz de seguridad pueden generar o descargar copias.
        </p>
      </div>
    </Modal>
  );
}
