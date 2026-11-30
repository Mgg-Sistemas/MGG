/* ============================================================
   Mineral Group Guayana · Administración · compartir un reporte por WhatsApp
   Reutiliza el diseño compacto ejecutivo de WhatsappReporteEjecutivoModal.
   ============================================================ */
import { WhatsappReporteEjecutivoModal } from '@/shared/ui/WhatsappReporteEjecutivoModal';

export function WhatsAppReporteModal({ titulo, texto, onClose }: {
  titulo: string;
  texto: string;
  onClose: () => void;
}) {
  return (
    <WhatsappReporteEjecutivoModal
      titulo={titulo}
      subtitulo="Copia el mensaje o envíalo directo al grupo de WhatsApp con formato y emojis."
      icono="💬"
      texto={texto}
      onClose={onClose}
    />
  );
}
