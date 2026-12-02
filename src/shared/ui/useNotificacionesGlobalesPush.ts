/* ============================================================
   MGG · Vigilante Global de Notificaciones Push en Segundo Plano
   Se monta una sola vez en `AppShell` para que alertas y recordatorios
   funcionen sin tener que abrir cada módulo e incluso en segundo plano:
     1. Recordatorios de Reporte del Día (Retenciones, Administración, Acopio).
     2. Nuevas facturas entrantes en el Buzón Móvil (`retencion_facturas_externas`).
     3. Documentos próximos a vencer o caducados de Administración (1 vez por sesión).
   ============================================================ */
import { useEffect, useRef } from 'react';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { listFacturasBuzon, ultimaCreacionBuzon } from '@/modules/retenciones/facturasBuzon.repository';
import { lanzarAvisoFactura, yaFueAvisadaFactura } from '@/modules/retenciones/notificacionesDispositivo';
import { crearRepoSupabase } from '@/modules/administracion/admin.repository';
import {
  dispararSonidoAlertaAdmin,
  emitirNotificacionPushNativa,
  evaluarAlertasDocumentos,
} from '@/modules/administracion/notificacionesAdministracion';
import { notify } from '@/shared/lib/notify';
import { getSupabase, isSupabaseConfigured } from '@/shared/lib/supabase';
import { useRealtime } from '@/shared/lib/useRealtime';
import { marcarNotifLocalReciente } from '@/shared/lib/webpush';
import { useRecordatorioJornada } from './RecordatorioJornada';

const SESSION_ADMIN_DOCS = 'mgg.admin.alertas_notificadas_session';

/** Vigilante global de avisos de jornada, buzón móvil de retenciones y documentos administrativos. */
export function useNotificacionesGlobalesPush(): void {
  const { user } = useSession();
  const { can, isAdmin, appUser, loading } = usePermissions();

  const puedeRetencionesEsc = !loading && Boolean(user) && can('retenciones', 'escritura');
  const puedeAdminEsc = !loading && Boolean(user) && can('administracion', 'escritura');
  const puedeAcopioEsc = !loading && Boolean(user) && can('acopio', 'escritura');

  // 1. Recordatorios de Reporte del Día activos en toda la aplicación
  useRecordatorioJornada({
    modulo: 'retenciones',
    tieneEscritura: puedeRetencionesEsc,
    isAdmin,
    departamento: appUser?.departamento,
  });
  useRecordatorioJornada({
    modulo: 'administracion',
    tieneEscritura: puedeAdminEsc,
    isAdmin,
    departamento: appUser?.departamento,
  });
  useRecordatorioJornada({
    modulo: 'acopio',
    tieneEscritura: puedeAcopioEsc,
    isAdmin,
    departamento: appUser?.departamento,
  });

  // 2. Vigilante global del Buzón Móvil de Retenciones (`retencion_facturas_externas`, activo en segundo plano)
  const puedeVerRetenciones = !loading && Boolean(user?.id) && can('retenciones');
  const ultimaBuzonRef = useRef<string | null>(null);

  useEffect(() => {
    if (!puedeVerRetenciones || !isSupabaseConfigured) {
      ultimaBuzonRef.current = null;
      return;
    }
    try { getSupabase(); } catch { return; }

    let cancelado = false;
    void listFacturasBuzon()
      .then((facs) => {
        if (!cancelado) ultimaBuzonRef.current = ultimaCreacionBuzon(facs);
      })
      .catch(() => { /* sin buzón en BD */ });

    return () => { cancelado = true; };
  }, [puedeVerRetenciones]);

  useRealtime(
    ['retencion_facturas_externas'],
    () => {
      if (!puedeVerRetenciones || !isSupabaseConfigured) return;
      void (async () => {
        try {
          const facs = await listFacturasBuzon();
          const ultima = ultimaCreacionBuzon(facs);
          if (ultimaBuzonRef.current === null) {
            ultimaBuzonRef.current = ultima;
            return;
          }
          if (ultima > ultimaBuzonRef.current && facs.length > 0) {
            const facReciente = facs[0];
            if (!yaFueAvisadaFactura(facReciente.id)) {
              lanzarAvisoFactura(facReciente, { conSonido: true });
              const titulo = `🧾 Factura recibida de ${facReciente.proveedorNombre || 'Proveedor'}: ${facReciente.facturaNumero || 'S/N'}`;
              marcarNotifLocalReciente(titulo);
              notify(titulo, 'info', {
                push: true,
                modulo: 'retenciones',
                link: '#/app/retenciones',
                dedup_key: `buzon:${facReciente.id}`,
                detail: `Monto: ${facReciente.moneda === 'USD' ? '$' : 'Bs'} ${Number(facReciente.montoTotal || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}`,
              });
            }
          }
          ultimaBuzonRef.current = ultima;
        } catch { /* best-effort */ }
      })();
    },
    { enabled: puedeVerRetenciones && isSupabaseConfigured, background: true },
  );

  // 3. Chequeo global único por sesión de documentos vencidos/por vencer de Administración
  const puedeVerAdmin = !loading && Boolean(user?.id) && can('administracion');
  const adminChequeadoRef = useRef(false);

  useEffect(() => {
    if (!puedeVerAdmin) {
      adminChequeadoRef.current = false;
      return;
    }
    if (adminChequeadoRef.current) return;
    adminChequeadoRef.current = true;

    let cancelado = false;
    void (async () => {
      try {
        const docs = await crearRepoSupabase().listDocumentos();
        if (cancelado || !docs.length) return;
        const { nuevasParaSonar } = evaluarAlertasDocumentos(docs);
        if (!nuevasParaSonar.length) return;

        const raw = sessionStorage.getItem(SESSION_ADMIN_DOCS);
        const yaNotificados = new Set<string>(raw ? JSON.parse(raw) : []);
        const pendientes = nuevasParaSonar.filter((a) => !yaNotificados.has(`${a.docId}_${a.hitoActual}`));
        if (!pendientes.length) return;

        for (const p of pendientes) yaNotificados.add(`${p.docId}_${p.hitoActual}`);
        sessionStorage.setItem(SESSION_ADMIN_DOCS, JSON.stringify(Array.from(yaNotificados)));

        dispararSonidoAlertaAdmin();
        const masUrgente = pendientes[0];
        const titulo = pendientes.length === 1
          ? `💼 Alerta de Documento · ${masUrgente.empresaClave}`
          : `💼 Administración: ${pendientes.length} alertas de vigencia`;
        const cuerpo = pendientes.length === 1
          ? `«${masUrgente.nombre}»: ${masUrgente.mensaje}`
          : `«${masUrgente.nombre}» y otros documentos requieren atención.`;
        void emitirNotificacionPushNativa(titulo, cuerpo, '#/app/administracion');
      } catch { /* best-effort */ }
    })();

    return () => { cancelado = true; };
  }, [puedeVerAdmin]);
}
