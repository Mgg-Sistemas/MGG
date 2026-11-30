/* ============================================================
   Mineral Group Guayana · Modal Ejecutivo de Reportes para WhatsApp
   Diseño compacto (max-width 780px), con cabecera ejecutiva,
   desplazamiento entre reportes WhatsApp similares del módulo,
   controles limpios y vista previa con CompartirWhatsapp.
   ============================================================ */
import type { ReactNode } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import './whatsappEjecutivoModal.css';

export interface OpcionReporteWhatsapp {
  id: string;
  label: string;
  title?: string;
}

export interface WhatsappReporteEjecutivoModalProps {
  titulo: string;
  subtitulo?: string;
  icono?: string;
  texto: string;
  cargando?: boolean;
  opciones?: OpcionReporteWhatsapp[];
  opcionActiva?: string;
  onCambiarOpcion?: (id: string) => void;
  controles?: ReactNode;
  sugerencia?: ReactNode;
  accionHeader?: ReactNode;
  onAccionWhatsapp?: () => void;
  onClose: () => void;
}

export function WhatsappReporteEjecutivoModal({
  titulo,
  subtitulo = 'Listo para enviar al grupo de WhatsApp con formato y emojis.',
  icono = '📲',
  texto,
  cargando = false,
  opciones,
  opcionActiva,
  onCambiarOpcion,
  controles,
  sugerencia,
  accionHeader,
  onAccionWhatsapp,
  onClose,
}: WhatsappReporteEjecutivoModalProps) {
  return (
    <Modal
      title={`${icono} WhatsApp · ${titulo}`}
      size="lg"
      compact
      style={{ maxWidth: 780, width: '95vw' }}
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '.75rem', flexWrap: 'wrap' }}>
          <span className="muted" style={{ fontSize: '.76rem' }}>
            💡 Puedes copiar o compartir directo al grupo sin perder emojis ni saltos.
          </span>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      }
    >
      <div className="wsp-exec-wrap">
        <div className="wsp-exec-header">
          <div className="wsp-exec-header-left">
            <div className="wsp-exec-icon" aria-hidden="true">{icono}</div>
            <div style={{ minWidth: 0 }}>
              <h3 className="wsp-exec-title">{titulo}</h3>
              <p className="wsp-exec-sub">{subtitulo}</p>
            </div>
          </div>
          {accionHeader}
        </div>

        {opciones && opciones.length > 1 && onCambiarOpcion && (
          <div className="wsp-exec-tabs" role="tablist" aria-label="Reportes de WhatsApp disponibles">
            {opciones.map((op) => (
              <button
                key={op.id}
                type="button"
                role="tab"
                aria-selected={opcionActiva === op.id}
                title={op.title}
                className={`wsp-exec-tab ${opcionActiva === op.id ? 'active' : ''}`}
                onClick={() => onCambiarOpcion(op.id)}
              >
                {op.label}
              </button>
            ))}
          </div>
        )}

        {controles && <div className="wsp-exec-controls">{controles}</div>}

        {sugerencia && <div className="wsp-exec-sugerencia">{sugerencia}</div>}

        {cargando ? (
          <div className="wsp-exec-controls" style={{ alignItems: 'center', padding: '1.5rem' }}>
            <span className="muted">Calculando resumen de la jornada…</span>
          </div>
        ) : (
          <CompartirWhatsapp texto={texto} onAccion={onAccionWhatsapp} />
        )}
      </div>
    </Modal>
  );
}
