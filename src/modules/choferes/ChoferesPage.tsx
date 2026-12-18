/* ============================================================
   MGG · Choferes / Conductores · La pantalla (12-10-2026)

   Seis pestañas sobre los mismos datos, cargados una vez acá y pasados a
   cada una (así el tablero, los viajes y los pagos siempre cuentan lo mismo):
     Tablero     → cuántos activos, en ruta, de descanso; alertas de documentos
     Expediente  → licencia, certificado médico y seguro de cada conductor; la flota
     Rutas       → órdenes de ruta con paradas, vehículo y estado
     Viáticos    → anticipos, gastos en ruta, devoluciones y liquidación por viaje
     Pagos       → recibo de viaje (tarifas + reembolsos − deducciones)
     Descansos   → la MISMA pestaña de RRHH, solo con los choferes y su propio tope

   El conductor es una ficha de RRHH (`personal`): acá no se crea gente, se le
   abre expediente a quien ya está en la nómina.
   ============================================================ */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { toast } from '@/shared/ui/Toast';
import { useRealtime } from '@/shared/lib/useRealtime';
import { BotonPapeleraRegistros } from '@/shared/ui/PapeleraRegistros';
import type { Personal } from '@/shared/lib/types';
import { listPersonal, listDocumentosDeTodos, type DocumentoPersonal } from '@/modules/rrhh/personal.repository';
import { listDescansos, type Descanso } from '@/modules/rrhh/descansos.repository';
import { DescansosTab } from '@/modules/rrhh/DescansosTab';
import { getTasaHoy } from '@/modules/tesoreria/tasas.repository';
import { ReporteDinamicoGenericoModal } from '@/shared/ui/ReporteDinamicoGenericoModal';
import { CONFIG_REPORTE_CHOFERES } from './choferesReporteDinamico';
import {
  accionesPapeleraChoferes, TABLAS_CHOFERES, esTablaFaltante, listConductores, listDocumentosChofer, listFlota, listPagos, listViajes, listViaticos,
  importarConductoresDesdeRrhh, esCargoDeChofer, mapearDocPersonalAChofer,
  type Conductor, type DocumentoChofer, type PagoViaje, type VehiculoFlota, type Viaje, type Viatico,
} from './choferes.repository';
import { hoyVE, nombreDeConductor } from './choferes';
import { TableroTab } from './TableroTab';
import { ExpedienteTab } from './ExpedienteTab';
import { ViaticosTab } from './ViaticosTab';
import { GuiasTab } from './GuiasTab';
import { NominaViajesTab } from './NominaViajesTab';

type Vista = 'tablero' | 'expediente' | 'nomina' | 'viaticos' | 'guias' | 'descansos' | 'viajes' | 'pagos';

const TABS: { key: Vista; label: string; icon: string }[] = [
  { key: 'tablero', label: 'Tablero', icon: '📊' },
  { key: 'expediente', label: 'Expediente y flota', icon: '🪪' },
  { key: 'nomina', label: 'Nómina y viajes', icon: '📋' },
  { key: 'viaticos', label: 'Viáticos y caja chica', icon: '💵' },
  { key: 'guias', label: 'Guías', icon: '📑' },
  { key: 'descansos', label: 'Descansos', icon: '🏠' },
];

/** Clave con la que Descansos guarda el tope y las selecciones de los choferes (ver DescansosTab). */
export const CLAVE_DESCANSOS_CHOFERES = 'MGG·choferes';

export interface DatosChoferes {
  conductores: Conductor[];
  personal: Personal[];
  flota: VehiculoFlota[];
  viajes: Viaje[];
  viaticos: Viatico[];
  pagos: PagoViaje[];
  descansos: Descanso[];
  /** Documentos de los conductores (vigentes e históricos). */
  documentos: DocumentoChofer[];
  /** La tabla de documentos todavía no existe en la base (falta correr choferes-documentos.sql). */
  docsSinInstalar: boolean;
  tasa: number | null;
  hoy: string;
  loading: boolean;
  recargar: () => Promise<void>;
}

export interface PropsTab {
  datos: DatosChoferes;
  canWrite: boolean;
  actor: string;
  actorName: string | null;
}

export function ChoferesPage() {
  const { user } = useSession();
  const { can, appUser } = usePermissions();
  const canWrite = can('choferes', 'escritura');
  const actor = user?.email ?? 'sistema';
  const actorName = appUser?.nombre ?? null;
  const [vista, setVista] = useState<Vista>('tablero');

  const [conductores, setConductores] = useState<Conductor[]>([]);
  const [personal, setPersonal] = useState<Personal[]>([]);
  const [flota, setFlota] = useState<VehiculoFlota[]>([]);
  const [viajes, setViajes] = useState<Viaje[]>([]);
  const [viaticos, setViaticos] = useState<Viatico[]>([]);
  const [pagos, setPagos] = useState<PagoViaje[]>([]);
  const [descansos, setDescansos] = useState<Descanso[]>([]);
  const [documentos, setDocumentos] = useState<DocumentoChofer[]>([]);
  const [docsSinInstalar, setDocsSinInstalar] = useState(false);
  const [tasa, setTasa] = useState<number | null>(null);
  const [reporteDinamicoOpen, setReporteDinamicoOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sinInstalar, setSinInstalar] = useState(false);
  const hoy = useMemo(hoyVE, []);

  const recargar = useCallback(async () => {
    try {
      // Personal de TODAS las empresas (MGG, MTO, etc.) para choferes de cualquier nómina
      const ps = await listPersonal(false, 'TODAS').catch(() => [] as Personal[]);
      let [cs, fl, vj, vt, pg, t, pDocs] = await Promise.all([
        listConductores(), listFlota(), listViajes(), listViaticos(), listPagos(),
        getTasaHoy().then((x) => x.usd ?? null).catch(() => null),
        listDocumentosDeTodos().catch(() => [] as DocumentoPersonal[]),
      ]);

      // Sincronización automática: cualquier empleado activo con cargo chofer/conductor aparece de inmediato
      const yaConductor = new Set(cs.map((c) => c.personal_id));
      const faltantes = ps.filter((p) => p.activo && esCargoDeChofer(p) && !yaConductor.has(p.id));
      if (faltantes.length > 0) {
        try {
          await importarConductoresDesdeRrhh(ps, cs, actor, actorName);
          cs = await listConductores();
        } catch {
          // Si no se puede insertar automáticamente, no se rompe la pantalla
        }
      }

      const ds = await listDescansos(cs.map((c) => c.personal_id).filter((x): x is string => !!x)).catch(() => [] as Descanso[]);
      // Los documentos tienen su propio SQL: si falta, el resto del módulo sigue andando.
      const docsPropios = await listDocumentosChofer().catch((e) => { if (esTablaFaltante(e)) { setDocsSinInstalar(true); return [] as DocumentoChofer[]; } throw e; });

      // Combinar documentos propios con documentos subidos en RRHH (licencias, certificados, etc.)
      const docsCombinados = [...docsPropios];
      const pathsVistos = new Set(docsPropios.map((d) => d.path));
      const choferPorPersonalId = new Map(cs.filter((c) => !!c.personal_id).map((c) => [c.personal_id as string, c.id]));

      for (const pd of pDocs) {
        const choferId = choferPorPersonalId.get(pd.personalId);
        if (choferId && !pathsVistos.has(pd.path)) {
          pathsVistos.add(pd.path);
          docsCombinados.push(mapearDocPersonalAChofer(pd, choferId));
        }
      }

      const porId = new Map(ps.map((p) => [p.id, p]));
      setPersonal(ps);
      setConductores(cs.map((c) => ({ ...c, personal: c.personal_id ? (porId.get(c.personal_id) ?? null) : null })));
      setFlota(fl); setViajes(vj); setViaticos(vt); setPagos(pg); setDescansos(ds); setTasa(t);
      setDocumentos(docsCombinados); if (docsPropios.length || docsCombinados.length) setDocsSinInstalar(false);
      setSinInstalar(false);
    } catch (e) {
      if (esTablaFaltante(e)) setSinInstalar(true);
      else toast(e instanceof Error ? e.message : 'No se pudo cargar el módulo de choferes', 'error');
    } finally { setLoading(false); }
  }, [actor, actorName]);
  useEffect(() => { void recargar(); }, [recargar]);
  // Silencioso: el cambio de otro usuario no deja la pantalla en «Cargando…».
  useRealtime([...TABLAS_CHOFERES, 'cajas', 'caja_saldos'], () => { void recargar(); });

  const datos: DatosChoferes = useMemo(() => ({
    conductores, personal, flota, viajes, viaticos, pagos, descansos, documentos, docsSinInstalar, tasa, hoy, loading, recargar,
  }), [conductores, personal, flota, viajes, viaticos, pagos, descansos, documentos, docsSinInstalar, tasa, hoy, loading, recargar]);

  // Para la pestaña Descansos: solo las fichas con expediente de conductor activo.
  const idsConductores = useMemo(() => new Set(conductores.filter((c) => c.activo && c.personal_id).map((c) => c.personal_id as string)), [conductores]);
  const soloChoferes = useCallback((p: Personal) => idsConductores.has(p.id), [idsConductores]);

  const props: PropsTab = { datos, canWrite, actor, actorName };

  return (
    <div>
      <div style={{ marginBottom: '1rem' }}>
        <h1 style={{ margin: 0 }}>🚛 Choferes / Conductores</h1>
        <p className="hint muted" style={{ margin: '.25rem 0 0' }}>
          Flota y conductores: expediente con vigencias, órdenes de ruta, viáticos, pagos por viaje y descansos. Los conductores son fichas de RRHH.
        </p>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginTop: '.5rem', alignItems: 'center' }}>
          <button type="button" className="btn btn-ghost" onClick={() => setReporteDinamicoOpen(true)}>📊 Reporte dinámico</button>
          {!sinInstalar && <BotonPapeleraRegistros acciones={accionesPapeleraChoferes} onChanged={() => void recargar()} />}
        </div>
      </div>

      {sinInstalar && (
        <div className="aviso warning" style={{ marginBottom: '1rem' }}>
          <span className="aviso-icono">⚠</span>
          <div>
            <strong>El módulo todavía no está instalado en la base de datos.</strong> Hay que ejecutar el archivo
            <code> supabase/sql/choferes/choferes-modulo.sql</code> en el editor SQL de Supabase (crea las tablas, las reglas de acceso y el tiempo real). Después, recarga esta página.
          </div>
        </div>
      )}

      <div className="view-toggle" role="tablist" aria-label="Vista de Choferes" style={{ marginBottom: '1rem', flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <button key={t.key} className={vista === t.key ? 'active' : ''} onClick={() => setVista(t.key)}>{t.icon} {t.label}</button>
        ))}
      </div>

      {vista === 'tablero' && <TableroTab {...props} irA={(v) => setVista(v)} />}
      {vista === 'expediente' && <ExpedienteTab {...props} />}
      {(vista === 'nomina' || vista === 'viajes' || vista === 'pagos') && <NominaViajesTab {...props} />}
      {vista === 'viaticos' && <ViaticosTab {...props} />}
      {vista === 'guias' && <GuiasTab {...props} />}
      {vista === 'descansos' && (
        <DescansosTab canWrite={canWrite} actor={actor} actorName={actorName} empresa="TODAS"
          soloPersonal={soloChoferes} claveConfig={CLAVE_DESCANSOS_CHOFERES} etiquetaGente="conductores activos"
          onDescansosChanged={() => void recargar()} />
      )}
      {reporteDinamicoOpen && (
        <ReporteDinamicoGenericoModal
          config={CONFIG_REPORTE_CHOFERES}
          onClose={() => setReporteDinamicoOpen(false)}
        />
      )}
    </div>
  );
}

/* ───────────── Ayudantes compartidos por las pestañas ───────────── */

/** Nombre del conductor: de su ficha de RRHH o, si es externo, de su expediente. */
export function nombreConductor(c: Conductor | undefined | null): string {
  return nombreDeConductor(c);
}

export function textoVehiculo(v: VehiculoFlota | undefined | null): string {
  if (!v) return '—';
  const partes = [v.marca, v.modelo].filter(Boolean).join(' ');
  return `${partes || 'Vehículo'} · ${v.placa}`;
}

/** Fecha y hora local corta: 12/10/2026 08:30. */
export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-VE', { timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Valor para un <input type="datetime-local"> a partir de un ISO (hora de Venezuela). */
export function aDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const g = (t: string) => partes.find((p) => p.type === t)?.value ?? '00';
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}`;
}

/** Ahora, listo para un <input type="datetime-local">. */
export function ahoraLocal(): string {
  return aDatetimeLocal(new Date().toISOString());
}
