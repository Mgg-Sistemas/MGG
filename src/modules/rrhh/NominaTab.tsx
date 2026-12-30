import { CargaFilas, CargaModulo } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { EmptyState } from '@/shared/ui/EmptyState';
import { toast } from '@/shared/ui/Toast';
import { notify } from '@/shared/lib/notify';
import { money, date, dateTime, redondearArriba5 } from '@/shared/lib/format';
import { useRealtime } from '@/shared/lib/useRealtime';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import type { Personal, AnticipoPrestamo, NominaRenglon, DeduccionRef } from '@/shared/lib/types';
import { aReal, getTasaBrl, getTasaHoy, refrescarBrl, round2 } from '../tesoreria/tasas.repository';
import { listPersonal, setPersonalActivo } from './personal.repository';
import { DescargarAbonosRrhh } from './DescargarAbonosRrhh';
import { leerFichaBancaria } from './cargaMasivaNomina';
import { listAnticiposActivos } from './anticipos.repository';
import { EMPRESA_POR_DEFECTO, pagaEnReal, type Empresa } from './empresa';
import { ConversorReal } from './ConversorReal';
import { reales, tasaRealTexto } from './nominaReciboPdf';
import {
  agruparRecibosPorFecha, alternarGrupo, alternarUno, estadoDelGrupo, etiquetaGrupo,
  nombreNomina, nombreSugerido, seleccionados,
} from './nominaLote';
import {
  MOTIVO_MINIMO, estaCerrada, etiquetaSeleccion, filtrarFilasPersonal, marcarFilas,
  motivoEliminacionValido, motivoNoCargar, nominaAbierta,
} from './nominaPeriodos';
import { diasDeFecha, diasDesdeIngreso, ingresaEnLaQuincena, rangoQuincena } from './diasQuincena';
import { ResumenNominaModal } from './ResumenNominaModal';
// descargarNominaReciboPdf se importa dinámicamente (al generar) para no cargar jsPDF al abrir.
import {
  cargarNomina, listNominas, listNominasEliminadas, listRenglones, eliminarNomina, recuperarNomina,
  vaciarPapeleraNomina, calcularRenglon,
  type NominaPeriodoResumen, type RenglonInput,
} from './nomina.repository';

/** Aviso corto para los botones que una nómina cerrada ya no admite. */
const HINT_CERRADA = 'Nómina cerrada (pagada en su totalidad): no se modifica ni se elimina.';

const bs = (n: number) => 'Bs ' + Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function NominaTab({ canWrite, actor, actorName, empresa = EMPRESA_POR_DEFECTO }: {
  canWrite: boolean; actor: string; actorName: string | null; empresa?: Empresa;
}) {
  const { isAdmin } = usePermissions();
  const [nominas, setNominas] = useState<NominaPeriodoResumen[]>([]);
  const [eliminadas, setEliminadas] = useState<NominaPeriodoResumen[]>([]);
  const [loading, setLoading] = useState(true);
  const [cargarOpen, setCargarOpen] = useState(false);
  const [liqOpen, setLiqOpen] = useState(false);
  const [papeleraOpen, setPapeleraOpen] = useState(false);
  const [verPeriodo, setVerPeriodo] = useState<NominaPeriodoResumen | null>(null);
  const [resumenOpen, setResumenOpen] = useState(false);

  const recargar = useCallback(async () => {
    setLoading(true);
    try {
      const [vivas, enPapelera] = await Promise.all([listNominas(empresa), listNominasEliminadas(empresa)]);
      setNominas(vivas); setEliminadas(enPapelera);
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cargar', 'error'); }
    finally { setLoading(false); }
  }, [empresa]);
  useEffect(() => { void recargar(); }, [recargar]);
  useRealtime(['nomina_periodos', 'nomina_renglones'], () => { void recargar(); });

  // Una sola quincena abierta a la vez: mientras la anterior no se pague
  // completa, «+ Cargar nómina» queda apagado y dice cuál es la que falta.
  const abierta = useMemo(() => nominaAbierta(nominas), [nominas]);
  const noCargar = motivoNoCargar(abierta);

  // Eliminar = mandar a la papelera, con motivo. El diálogo es del sistema
  // (no el cartel gris del navegador) y pide el porqué antes de habilitarse.
  const [porBorrar, setPorBorrar] = useState<NominaPeriodoResumen | null>(null);
  async function confirmarBorrado(motivo: string) {
    if (!porBorrar) return;
    try {
      await eliminarNomina(porBorrar.id, motivo, actor);
      setPorBorrar(null); await recargar();
      toast('Nómina enviada a la papelera', 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); setPorBorrar(null); }
  }

  // Comprobante de pago (PDF, uno por trabajador, con firmas).
  async function pdfNomina(p: NominaPeriodoResumen) {
    try {
      const [rens, pers] = await Promise.all([listRenglones(p.id), listPersonal(false, empresa)]);
      if (!rens.length) { toast('La nómina no tiene renglones', 'error'); return; }
      const cedulas = Object.fromEntries(pers.map((x) => [x.id, x.cedula]));
      const { descargarNominaReciboPdf } = await import('./nominaReciboPdf');
      await descargarNominaReciboPdf(rens, { periodo: p, cedulas });
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'); }
  }

  function estadoBadge(p: NominaPeriodoResumen) {
    if (estaCerrada(p) || (p.pendientes === 0 && p.total_renglones > 0)) {
      return <span className="badge" style={{ color: 'var(--success)' }} title={HINT_CERRADA}>✓ Nómina Pagada · 🔒 cerrada</span>;
    }
    if (p.pagados > 0) return <span className="badge" style={{ color: 'var(--warning)' }}>Faltan {p.pendientes} por pagar</span>;
    return <span className="badge" style={{ color: 'var(--primary)' }}>Cargada · {p.pendientes} por pagar</span>;
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.6rem' }}>
        <div className="muted" style={{ fontSize: '.88rem' }}>Nómina quincenal · se paga desde Tesorería.</div>
        <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
          {/* Lo ve cualquiera con acceso a la pestaña: es un reporte, no cambia nada. */}
          <button className="btn btn-ghost" onClick={() => setResumenOpen(true)} title="Tabla con lo que cobró cada persona, por nómina o en general, en Excel o PDF">📊 Resumen de nómina</button>
          {/* Recuperar conserva la regla de administrador. Vaciar usa el permiso de RRHH. */}
          <button className="btn btn-ghost" onClick={() => setPapeleraOpen(true)} title="Nóminas eliminadas: quién, cuándo y por qué">
            🗑 Papelera ({eliminadas.length})
          </button>
          {canWrite && <button className="btn btn-ghost" onClick={() => setLiqOpen(true)}>🧾 Liquidación / pago extraordinario</button>}
          {canWrite && (
            <button className="btn btn-primary" onClick={() => setCargarOpen(true)} disabled={!!noCargar} title={noCargar ?? 'Cargar la nómina de la quincena'}>
              + Cargar nómina
            </button>
          )}
        </div>
      </div>
      {noCargar && (
        <div className="card" style={{ borderColor: 'var(--warning)', padding: '.55rem .75rem', marginBottom: '.8rem', fontSize: '.86rem' }}>
          ⏳ {noCargar} Se paga desde <a href="#/app/tesoreria">Tesorería</a>.
        </div>
      )}

      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th>Nómina</th><th>Fecha</th><th style={{ textAlign: 'center' }}>Personas</th><th style={{ textAlign: 'right' }}>Total</th><th style={{ textAlign: 'center' }}>Estado</th><th>Cargada</th><th style={{ textAlign: 'center' }}>Acciones</th></tr></thead>
          <tbody>
            {loading && <CargaFilas columnas={7} etiqueta={"Cargando…"} />}
            {!loading && !nominas.length && <tr><td colSpan={7}><EmptyState message="Sin nóminas cargadas" icon="📋" /></td></tr>}
            {!loading && nominas.map((p) => (
              <tr key={p.id}>
                {/* El nombre abre la nómina. Es el gesto natural —se toca lo que
                    se quiere ver— y el 👁 de la derecha sigue estando. */}
                <td>
                  <button className="btn-link" onClick={() => setVerPeriodo(p)} title="Ver los renglones de esta nómina"
                    style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'var(--primary, #ff8a00)', fontWeight: 700, cursor: 'pointer', textAlign: 'left' }}>
                    {nombreNomina(p)}
                  </button>
                  <div className="mono muted" style={{ fontSize: '.7rem' }}>{p.codigo}</div>
                </td>
                <td className="muted">{p.periodo_desde ? (p.periodo_hasta && p.periodo_hasta !== p.periodo_desde ? `${date(p.periodo_desde)} → ${date(p.periodo_hasta)}` : date(p.periodo_desde)) : '—'}</td>
                <td style={{ textAlign: 'center' }}>{p.pagados}/{p.total_renglones}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(p.total_usd)}</td>
                <td style={{ textAlign: 'center' }}>{estadoBadge(p)}</td>
                <td className="muted">{dateTime(p.created_at)}</td>
                <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                  <button className="btn btn-sm btn-ghost" onClick={() => setVerPeriodo(p)} title="Ver detalle">👁</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => pdfNomina(p)} title="Comprobante de pago (PDF con firmas)">📄 PDF</button>
                  {/* Eliminar solo mientras no haya pagos. Cerrada → candado con el porqué;
                      con pagos a medias → el aviso de siempre. */}
                  {canWrite && (estaCerrada(p)
                    ? <span className="muted" title={HINT_CERRADA} aria-label={HINT_CERRADA} style={{ padding: '0 .4rem', cursor: 'help' }}>🔒</span>
                    : p.pagados === 0
                      ? <button className="btn btn-sm btn-ghost" onClick={() => setPorBorrar(p)} title="Eliminar (va a la papelera, con motivo)" style={{ color: 'var(--danger)' }}>🗑</button>
                      : <span className="muted" title="Ya tiene pagos realizados: no se puede eliminar." style={{ padding: '0 .4rem', cursor: 'help' }}>🔒</span>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {cargarOpen && <CargarNominaModal empresa={empresa} actor={actor} actorName={actorName} onClose={() => setCargarOpen(false)} onSaved={async () => { setCargarOpen(false); await recargar(); }} />}
      {liqOpen && <LiquidacionModal empresa={empresa} actor={actor} actorName={actorName} onClose={() => setLiqOpen(false)} onSaved={async () => { setLiqOpen(false); await recargar(); }} />}
      {verPeriodo && <NominaDetalleModal key={verPeriodo.id} periodo={verPeriodo} empresa={empresa} permiteAbonos={canWrite} onClose={() => setVerPeriodo(null)} />}
      {resumenOpen && <ResumenNominaModal empresa={empresa} onClose={() => setResumenOpen(false)} />}
      {porBorrar && (
        <EliminarNominaModal periodo={porBorrar} onConfirm={(motivo) => void confirmarBorrado(motivo)} onCancel={() => setPorBorrar(null)} />
      )}
      {papeleraOpen && (
        <PapeleraModal eliminadas={eliminadas} isAdmin={isAdmin} abierta={abierta} empresa={empresa}
          onClose={() => setPapeleraOpen(false)} onChanged={recargar} />
      )}
    </div>
  );
}

/* ───────── Eliminar (a la papelera) con motivo ───────── */
function EliminarNominaModal({ periodo, onConfirm, onCancel }: {
  periodo: NominaPeriodoResumen; onConfirm: (motivo: string) => void; onCancel: () => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);
  const valido = motivoEliminacionValido(motivo);
  return (
    <Modal title="Eliminar nómina" size="sm" onClose={() => !saving && onCancel()} footer={
      <>
        <button className="btn btn-ghost" onClick={onCancel} disabled={saving}>Cancelar</button>
        <button className="btn btn-danger" disabled={!valido || saving} title={valido ? 'Mandar a la papelera' : `Escribí el motivo (mínimo ${MOTIVO_MINIMO} caracteres)`}
          onClick={() => { setSaving(true); onConfirm(motivo.trim()); }}>
          {saving ? 'Eliminando…' : '🗑 Eliminar'}
        </button>
      </>
    }>
      <p style={{ marginTop: 0 }}>
        La nómina <strong>«{nombreNomina(periodo)}»</strong> <span className="mono muted">({periodo.codigo})</span> va a la <strong>papelera</strong>:
        no desaparece, queda con quién la eliminó, cuándo y por qué. Un administrador puede recuperarla.
      </p>
      <div className="form-row">
        <label htmlFor="nom-elim-motivo">Motivo (obligatorio)</label>
        <textarea id="nom-elim-motivo" className="input" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)}
          placeholder="Ej.: se cargó con los días equivocados; se vuelve a cargar" autoFocus />
        <small className="hint muted">Mínimo {MOTIVO_MINIMO} caracteres. Solo se puede eliminar si no tiene pagos.</small>
      </div>
    </Modal>
  );
}

/* ───────── Papelera ───────── */
function PapeleraModal({ eliminadas, isAdmin, abierta, empresa, onClose, onChanged }: {
  eliminadas: NominaPeriodoResumen[]; isAdmin: boolean; abierta: NominaPeriodoResumen | null; empresa: Empresa;
  onClose: () => void; onChanged: () => Promise<void>;
}) {
  const { can } = usePermissions();
  const puedeVaciar = can('rrhh', 'vaciar_papelera');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [vaciar, setVaciar] = useState<string[] | null>(null);
  const SOLO_ADMIN = 'Solo un administrador puede hacer esto.';

  async function recuperar(p: NominaPeriodoResumen) {
    setOcupado(p.id);
    try { await recuperarNomina(p.id); await onChanged(); toast(`Nómina «${nombreNomina(p)}» recuperada`, 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo recuperar', 'error'); }
    finally { setOcupado(null); }
  }

  async function confirmarVaciar(ids: string[]) {
    setVaciar(null); setOcupado('*');
    try {
      const n = await vaciarPapeleraNomina(ids, empresa);
      await onChanged();
      toast(n ? `Papelera vaciada: ${n} nómina(s) borrada(s) definitivamente` : 'La papelera ya estaba vacía', 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo vaciar la papelera', 'error'); }
    finally { setOcupado(null); }
  }

  /** Por qué no se puede recuperar ESTA (además de no ser admin). */
  function porQueNoRecuperar(p: NominaPeriodoResumen): string | null {
    if (!isAdmin) return SOLO_ADMIN;
    if (p.tipo === 'quincena' && !estaCerrada(p) && abierta) return `Ya hay una nómina abierta («${nombreNomina(abierta)}»): pagala completa antes de recuperar otra.`;
    return null;
  }

  return (
    <Modal title={`🗑 Papelera de nóminas (${eliminadas.length})`} size="lg" onClose={onClose} footer={
      <>
        {!!eliminadas.length && (
          <button className="btn btn-danger" onClick={() => setVaciar(eliminadas.map((p) => p.id))} disabled={!puedeVaciar || ocupado !== null}
            title={puedeVaciar ? 'Borrar definitivamente las nóminas de la papelera' : 'Requiere el permiso Vaciar papelera de RRHH'}>
            🧹 Vaciar papelera
          </button>
        )}
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      </>
    }>
      <p className="hint muted" style={{ marginTop: 0, fontSize: '.86rem' }}>
        Las nóminas eliminadas no se borran: quedan acá con quién, cuándo y por qué.
        {' Los administradores pueden recuperarlas. Para vaciar la papelera se requiere el permiso de RRHH.'}
      </p>
      {!eliminadas.length && <EmptyState message="La papelera está vacía" icon="🗑" />}
      {!!eliminadas.length && (
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.84rem' }}>
            <thead><tr><th>Nómina</th><th style={{ textAlign: 'center' }}>Personas</th><th style={{ textAlign: 'right' }}>Total</th><th>Eliminada</th><th>Motivo</th><th style={{ textAlign: 'center' }}>Acciones</th></tr></thead>
            <tbody>
              {eliminadas.map((p) => {
                const bloqueo = porQueNoRecuperar(p);
                return (
                  <tr key={p.id}>
                    <td>
                      <strong>{nombreNomina(p)}</strong>
                      <div className="mono muted" style={{ fontSize: '.7rem' }}>{p.codigo}{p.periodo_desde ? ` · ${date(p.periodo_desde)}` : ''}</div>
                    </td>
                    <td style={{ textAlign: 'center' }}>{p.total_renglones}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(p.total_usd)}</td>
                    <td className="muted">
                      {p.eliminado_en ? dateTime(p.eliminado_en) : '—'}
                      <div style={{ fontSize: '.72rem' }}>{p.eliminado_por || '—'}</div>
                    </td>
                    <td style={{ maxWidth: 260, whiteSpace: 'pre-wrap' }}>{p.eliminado_motivo || <span className="muted">—</span>}</td>
                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <button className="btn btn-sm btn-ghost" onClick={() => void recuperar(p)} disabled={!!bloqueo || ocupado !== null}
                        title={bloqueo ?? 'Volver a ponerla en la lista'}>
                        {ocupado === p.id ? 'Recuperando…' : '↩ Recuperar'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {vaciar && (
        <ConfirmDialog title="Vaciar papelera" danger confirmText="Sí, borrar definitivamente"
          message={`Se borrarán definitivamente ${vaciar.length} nómina(s) con sus renglones.`}
          onConfirm={() => void confirmarVaciar(vaciar)} onCancel={() => setVaciar(null)} />
      )}
    </Modal>
  );
}

/* ───────── Cargar nómina (vista previa con días y deducciones) ───────── */
interface FilaUI {
  persona: Personal;
  incluido: boolean;
  /** Días trabajados. Se pagan al sueldo diario. */
  dias: string;
  /** Días de descanso. Se pagan igual, pero el RECIBO los pide aparte. */
  descanso: string;
  deduc: Record<string, string>;   // anticipoId -> monto a descontar
}

function CargarNominaModal({ empresa, actor, actorName, onClose, onSaved }: {
  empresa: Empresa; actor: string; actorName: string | null; onClose: () => void; onSaved: () => void;
}) {
  // Fecha del día (local) y mes presente — la nómina se marca "hoy".
  const ahora = new Date();
  const hoyIso = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
  const mesLabel = ahora.toLocaleDateString('es-VE', { month: 'long', year: 'numeric', timeZone: 'America/Caracas' });
  // Los días de ESTA quincena: 11 trabajados fijos + el descanso que traiga el
  // mes (16 días en los de 31, 13 en febrero). Antes se cargaban a mano.
  // Quien ingresó dentro de la quincena cobra desde su ingreso (13-10-2026).
  const diasDeHoy = diasDeFecha(hoyIso);
  const quincena = rangoQuincena(hoyIso);
  // Período de la nómina (15-10-2026): antes se guardaba «desde» y «hasta» con la fecha
  // del día y el recibo salía con un período de un solo día. Arranca en la quincena de
  // hoy (1-15 / 16-fin de mes) y se puede corregir.
  const [desde, setDesde] = useState(quincena.desde);
  const [hasta, setHasta] = useState(quincena.hasta);
  const [diasBase, setDiasBase] = useState(diasDeHoy.total);
  const [tasa, setTasa] = useState(0);
  const [tasaFecha, setTasaFecha] = useState<string | null>(null);
  // Empresas cuya moneda de pago es el Real brasileño (23-10-2026): se trae la tasa R$/$ del día
  // (API pública) y queda en la nómina; el recibo de bonificación sale en $ y en R$.
  const esBrl = pagaEnReal(empresa);
  const [tasaBrl, setTasaBrl] = useState(0);
  const [tasaBrlFecha, setTasaBrlFecha] = useState<string | null>(null);
  const [actualizandoBrl, setActualizandoBrl] = useState(false);
  // Arranca con una sugerencia en vez de vacío: el campo se puede pisar, pero
  // así ninguna nómina queda sin nombre solo porque nadie escribió nada.
  const [nombre, setNombre] = useState(() => nombreSugerido('quincena', hoyIso));
  const [notas, setNotas] = useState('');
  const [anticipos, setAnticipos] = useState<AnticipoPrestamo[]>([]);
  const [filas, setFilas] = useState<FilaUI[]>([]);
  // Buscador sobre la lista de personal (nombre, cédula, cargo, departamento,
  // ficha…; sin distinguir acentos). «Seleccionar / Desmarcar todos» actúan
  // sobre lo que se ve con el filtro puesto; marcar de a uno sigue igual.
  const [buscar, setBuscar] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!esBrl) return;
    getTasaBrl().then((t) => { if (t.tasa != null) setTasaBrl(t.tasa); setTasaBrlFecha(t.fecha); }).catch(() => {});
  }, [esBrl]);
  async function actualizarTasaBrl() {
    setActualizandoBrl(true);
    try {
      const t = await refrescarBrl();
      setTasaBrl(t.tasa); setTasaBrlFecha(t.fecha);
      toast(`Tasa del Real actualizada: 1 $ = R$ ${tasaRealTexto(t.tasa)}`, 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo traer la tasa del Real', 'error'); }
    finally { setActualizandoBrl(false); }
  }

  useEffect(() => {
    getTasaHoy().then((t) => { if (t.usd != null) setTasa(t.usd); setTasaFecha(t.fecha); }).catch(() => {});
    Promise.all([listPersonal(true, empresa), listAnticiposActivos(empresa)]).then(([ps, as]) => {
      setAnticipos(as);
      setFilas(ps.map((p) => {
        const d = diasDesdeIngreso(hoyIso, p.fecha_ingreso);
        return {
        persona: p,
        incluido: d.total > 0,
        dias: String(d.trabajados),
        descanso: String(d.descanso),
        deduc: as.filter((a) => a.personal_id === p.id).reduce<Record<string, string>>((acc, a) => {
          const sug = a.cuota_sugerida != null ? Math.min(Number(a.cuota_sugerida), Number(a.saldo)) : 0;
          acc[a.id] = sug > 0 ? String(round2(sug)) : '';
          return acc;
        }, {}),
        };
      }));
    }).catch(() => {});
  }, []);

  // Al cambiar los días base, sincroniza las filas que aún no se tocaron individualmente.
  /**
   * Cambiar los días base reparte: los 11 trabajados no se mueven y el resto
   * es descanso. Si alguien pone menos de 11 —media quincena— todos esos
   * días son trabajados y no queda descanso. Quien ingresó dentro de la
   * quincena nunca pasa de los días que van de su ingreso al fin de ella.
   */
  function aplicarDiasBase(n: number) {
    setDiasBase(n);
    setFilas((fs) => fs.map((f) => {
      const d = diasDesdeIngreso(hoyIso, f.persona.fecha_ingreso, n);
      return { ...f, dias: String(d.trabajados), descanso: String(d.descanso) };
    }));
  }

  const anticiposDe = (pid: string) => anticipos.filter((a) => a.personal_id === pid);

  function calcFila(f: FilaUI) {
    const deducciones: DeduccionRef[] = anticiposDe(f.persona.id)
      .map((a) => ({ id: a.id, tipo: a.tipo, monto: round2(Math.min(Number(f.deduc[a.id]) || 0, Number(a.saldo))) }))
      .filter((d) => d.monto > 0);
    const c = calcularRenglon({
      sueldo_base_mensual: Number(f.persona.sueldo_base) || 0,
      dias_trabajados: Number(f.dias) || 0,
      dias_descanso: Number(f.descanso) || 0,
      deducciones,
    });
    return { deducciones, ...c };
  }

  const incluidas = filas.filter((f) => f.incluido);
  const totalNeto = useMemo(() => round2(incluidas.reduce((a, f) => a + calcFila(f).neto_usd, 0)), [filas, anticipos]);
  const visibles = useMemo(() => filtrarFilasPersonal(filas, buscar), [filas, buscar]);
  const idsVisibles = visibles.map((f) => f.persona.id);
  const visiblesMarcadas = visibles.filter((f) => f.incluido).length;
  const setIncluido = (id: string, incluido: boolean) => setFilas((fs) => marcarFilas(fs, [id], incluido));
  const cambiarFila = (id: string, cambio: Partial<FilaUI>) => setFilas((fs) => fs.map((x) => (x.persona.id === id ? { ...x, ...cambio } : x)));

  async function guardar() {
    setError(null);
    if (!incluidas.length) { setError('Incluí al menos un trabajador.'); return; }
    if (esBrl && !(tasaBrl > 0)) { setError('Indica la tasa del Real brasileño (R$ por $): los recibos de esta empresa salen en $ y en R$.'); return; }
    setSaving(true);
    try {
      const renglones: RenglonInput[] = incluidas.map((f) => {
        const { deducciones } = calcFila(f);
        return {
          personal_id: f.persona.id,
          nombre: `${f.persona.nombre} ${f.persona.apellido}`.trim(),
          cargo: f.persona.cargo ?? null,
          departamento: f.persona.departamento ?? null,
          sueldo_base_mensual: Number(f.persona.sueldo_base) || 0,
          dias_trabajados: Number(f.dias) || 0,
          dias_descanso: Number(f.descanso) || 0,
          deducciones,
        };
      });
      const per = await cargarNomina({
        empresa, nombre: nombre || null,
        periodo_desde: desde || hoyIso, periodo_hasta: hasta || desde || hoyIso, dias_base: diasBase,
        tasa_bcv: tasa || null, tasa_brl: esBrl ? tasaBrl : null, tasa_brl_fecha: esBrl ? tasaBrlFecha : null,
        notas: notas || null, renglones, actorEmail: actor, actorName,
      });
      notify(`Nómina «${nombreNomina(per)}» cargada · ${renglones.length} persona(s) · ${money(per.total_usd)}`, 'success', { link: '#/app/tesoreria' });
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar la nómina'); setSaving(false); }
  }

  return (
    <Modal title="Marcar nómina" size="xl" onClose={() => !saving && onClose()} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" onClick={guardar} disabled={saving}>{saving ? 'Cargando…' : `Cargar nómina · ${money(totalNeto)}`}</button>
      </>
    }>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}

      <div className="card" style={{ padding: '.75rem', marginBottom: '.75rem' }}>
        {/* El nombre va primero y ancho: es por lo que se la va a buscar
            después. El código (NOM-2026-0001) lo pone la base sola. */}
        <div className="form-row" style={{ marginBottom: '.7rem' }}>
          <label>Nombre de la nómina</label>
          <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)}
            placeholder="Ej: Primera quincena de septiembre 2026" />
          <small className="hint muted">Así la vas a reconocer en la lista. Si lo dejás vacío queda solo el código.</small>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.2rem', alignItems: 'flex-end' }}>
          <div>
            <div className="muted" style={{ fontSize: '.72rem' }}>Mes</div>
            <strong style={{ textTransform: 'capitalize' }}>{mesLabel}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: '.72rem' }}>Fecha</div>
            <strong className="mono">{date(hoyIso)}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: '.72rem' }}>Período · desde</div>
            <input type="date" className="input mono" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} style={{ width: 150 }} />
          </div>
          <div>
            <div className="muted" style={{ fontSize: '.72rem' }}>Período · hasta</div>
            <input type="date" className="input mono" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} style={{ width: 150 }} />
          </div>
          <div className="form-row" style={{ minWidth: 130 }}>
            <label style={{ fontSize: '.72rem' }}>Días base (quincena)</label>
            <input className="input mono" type="number" min={1} max={31} value={diasBase} onChange={(e) => aplicarDiasBase(Number(e.target.value) || 0)}
              title="11 trabajados fijos + el descanso que traiga el mes. Quien ingresó dentro de la quincena cobra desde su ingreso." />
            <small className="hint muted" style={{ fontSize: '.68rem' }}>{diasDeHoy.trabajados} trab. + {diasDeHoy.descanso} desc.</small>
          </div>
          <div className="form-row" style={{ minWidth: 170 }}>
            <label style={{ fontSize: '.72rem' }}>Tasa BCV (Bs/$){tasaFecha ? ` · ${date(tasaFecha)}` : ''}</label>
            <input className="input mono" type="number" min={0} step="any" value={tasa || ''} onChange={(e) => setTasa(Number(e.target.value) || 0)} placeholder="tasa del día" />
          </div>
          {esBrl && (
            <div className="form-row" style={{ minWidth: 190 }}>
              <label style={{ fontSize: '.72rem' }}>Tasa Real (R$/$){tasaBrlFecha ? ` · ${date(tasaBrlFecha)}` : ''}</label>
              <input className="input mono" name="cn-tasa-brl" type="number" min={0} step="any" value={tasaBrl || ''} onChange={(e) => setTasaBrl(Number(e.target.value) || 0)} placeholder="R$ por 1 $" />
              <small className="hint muted" style={{ fontSize: '.68rem' }}>
                {tasaBrl > 0 ? 'Del día; puedes ajustarla.' : 'No se pudo traer: escríbela.'} Queda en la nómina y en los recibos.
              </small>
            </div>
          )}
          <div className="form-row" style={{ flex: 1, minWidth: 180 }}>
            <label style={{ fontSize: '.72rem' }}>Notas (opcional)</label>
            <input className="input" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Comentario de la nómina" />
          </div>
        </div>
        <small className="hint muted" style={{ display: 'block', marginTop: '.5rem' }}>
          Marcá los trabajadores a pagar. Todo sale del <strong>ingreso mensual</strong>: sueldo diario = mensual ÷ 30, bruto = diario × (trabajados + descanso), neto = bruto − (anticipos + préstamos).
          La quincena arranca en <strong>11 días trabajados</strong> fijos más los de descanso del mes (16 días en los meses de 31, 13 en febrero); se puede ajustar por persona.
          En el <strong>recibo</strong> ese bruto se parte <strong>20 % sueldo</strong> y <strong>80 % bono</strong>, y se ve en Bs a la tasa de la quincena.
        </small>
        {esBrl && (
          <ConversorReal tasa={tasaBrl} tasaFecha={tasaBrlFecha} onTasa={setTasaBrl} onActualizar={() => void actualizarTasaBrl()} actualizando={actualizandoBrl} />
        )}
      </div>

      <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.5rem' }}>
        <input id="nom-buscar" className="input" style={{ flex: '1 1 220px' }} value={buscar} onChange={(e) => setBuscar(e.target.value)}
          placeholder="🔍 Buscar por nombre, cédula, cargo, departamento, ficha…" aria-label="Buscar trabajador" />
        <button type="button" className="btn btn-sm btn-ghost" disabled={!visibles.length || visiblesMarcadas === visibles.length}
          onClick={() => setFilas((fs) => marcarFilas(fs, idsVisibles, true))} title="Marca los que se ven con el filtro puesto; no toca al resto">
          ☑ {etiquetaSeleccion('Seleccionar', visibles.length, filas.length)}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={!visiblesMarcadas}
          onClick={() => setFilas((fs) => marcarFilas(fs, idsVisibles, false))} title="Desmarca los que se ven con el filtro puesto; no toca al resto">
          ☐ {etiquetaSeleccion('Desmarcar', visibles.length, filas.length)}
        </button>
        <span className="muted" style={{ fontSize: '.8rem' }}>
          {incluidas.length} de {filas.length} marcados{buscar.trim() ? ` · ${visibles.length} visibles` : ''}
        </span>
      </div>

      <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
        <table className="table" style={{ fontSize: '.82rem' }}>
          <thead><tr>
            <th style={{ width: 28 }}></th><th>Trabajador</th>
            <th style={{ textAlign: 'right' }}>Sueldo mes</th>
            <th style={{ textAlign: 'center', width: 70 }}>Días trab.</th>
            <th style={{ textAlign: 'center', width: 70 }}>Días desc.</th>
            <th style={{ textAlign: 'right' }}>Bruto</th>
            <th>Deducciones (anticipos/préstamos)</th>
            <th style={{ textAlign: 'right' }}>Neto USD</th>
            <th style={{ textAlign: 'right' }}>≈ Bs</th>
            {esBrl && <th style={{ textAlign: 'right' }}>≈ R$</th>}
          </tr></thead>
          <tbody>
            {!filas.length && <tr><td colSpan={esBrl ? 10 : 9} className="muted" style={{ textAlign: 'center' }}>Sin personal activo. Agregá trabajadores en la pestaña Personal.</td></tr>}
            {!!filas.length && !visibles.length && <tr><td colSpan={esBrl ? 10 : 9} className="muted" style={{ textAlign: 'center' }}>Nadie coincide con «{buscar.trim()}».</td></tr>}
            {visibles.map((f) => {
              const { deducciones, salario_bruto, neto_usd } = calcFila(f);
              const ants = anticiposDe(f.persona.id);
              return (
                <tr key={f.persona.id} style={{ opacity: f.incluido ? 1 : 0.45 }}>
                  <td><input type="checkbox" checked={f.incluido} onChange={(e) => setIncluido(f.persona.id, e.target.checked)} aria-label={`Incluir a ${f.persona.nombre} ${f.persona.apellido}`} /></td>
                  <td>{f.persona.nombre} {f.persona.apellido}<div className="muted" style={{ fontSize: '.72rem' }}>{f.persona.numero_ficha ? `N° ${f.persona.numero_ficha} · ` : ''}{f.persona.cedula ? `${f.persona.cedula} · ` : ''}{f.persona.departamento || ''}{f.persona.cargo ? ` · ${f.persona.cargo}` : ''}</div>
                    {ingresaEnLaQuincena(hoyIso, f.persona.fecha_ingreso) && (
                      <div style={{ fontSize: '.72rem', color: 'var(--warning)' }} title={`Quincena del ${date(quincena.desde)} al ${date(quincena.hasta)}: cobra desde su ingreso`}>
                        🆕 Ingresó el {date(f.persona.fecha_ingreso)} · {diasDesdeIngreso(hoyIso, f.persona.fecha_ingreso).total} día(s) de esta quincena
                      </div>
                    )}
                    {!!f.persona.fecha_ingreso && String(f.persona.fecha_ingreso).slice(0, 10) > quincena.hasta && (
                      <div style={{ fontSize: '.72rem', color: 'var(--danger)' }}>Ingresa el {date(f.persona.fecha_ingreso)}, después de esta quincena: 0 días</div>
                    )}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{money(f.persona.sueldo_base)}</td>
                  <td style={{ textAlign: 'center' }}>
                    <input className="input mono" type="number" min={0} max={31} value={f.dias} disabled={!f.incluido}
                      onChange={(e) => cambiarFila(f.persona.id, { dias: e.target.value })}
                      style={{ width: 56, textAlign: 'center' }} />
                  </td>
                  {/* Se pagan igual que los trabajados. Van aparte porque el
                      recibo los exige en dos renglones. */}
                  <td style={{ textAlign: 'center' }}>
                    <input className="input mono" type="number" min={0} max={31} value={f.descanso} disabled={!f.incluido}
                      title="Días de descanso: se pagan al mismo sueldo diario, pero salen en su propio renglón del recibo"
                      onChange={(e) => cambiarFila(f.persona.id, { descanso: e.target.value })}
                      style={{ width: 56, textAlign: 'center' }} />
                  </td>
                  <td className="mono" style={{ textAlign: 'right' }}>{money(salario_bruto)}</td>
                  <td>
                    {!ants.length ? <span className="muted">—</span> : ants.map((a) => (
                      <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: '.35rem', marginBottom: '.2rem' }}>
                        <span className="badge" style={{ fontSize: '.68rem' }}>{a.tipo === 'anticipo' ? 'Ant.' : 'Prést.'}</span>
                        <input className="input mono" type="number" min={0} max={Number(a.saldo)} step="any" value={f.deduc[a.id] ?? ''} disabled={!f.incluido}
                          onChange={(e) => cambiarFila(f.persona.id, { deduc: { ...f.deduc, [a.id]: e.target.value } })}
                          style={{ width: 90, textAlign: 'right' }} placeholder="0,00" />
                        <span className="muted" style={{ fontSize: '.7rem' }}>de {money(a.saldo)}</span>
                      </div>
                    ))}
                    {deducciones.length > 0 && <div className="muted" style={{ fontSize: '.7rem' }}>− {money(deducciones.reduce((s, d) => s + d.monto, 0))}</div>}
                  </td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                    {money(neto_usd)}
                    {redondearArriba5(neto_usd) > neto_usd && (
                      <div className="muted" style={{ fontSize: '.66rem', fontWeight: 400 }} title="Sugerido para pago en efectivo (redondeado al múltiplo de $5)">
                        💵 efectivo ≈ {money(redondearArriba5(neto_usd))}
                      </div>
                    )}
                  </td>
                  <td className="mono muted" style={{ textAlign: 'right' }}>{tasa > 0 ? bs(round2(neto_usd * tasa)) : '—'}</td>
                  {esBrl && <td className="mono muted" style={{ textAlign: 'right' }}>{tasaBrl > 0 ? reales(aReal(neto_usd, tasaBrl)) : '—'}</td>}
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr>
            <td colSpan={6} style={{ textAlign: 'right', fontWeight: 700 }}>TOTAL NETO ({incluidas.length} persona/s)</td>
            <td className="mono" style={{ textAlign: 'right', fontWeight: 800 }}>{money(totalNeto)}</td>
            <td className="mono muted" style={{ textAlign: 'right' }}>{tasa > 0 ? bs(round2(totalNeto * tasa)) : '—'}</td>
            {esBrl && <td className="mono muted" style={{ textAlign: 'right' }}>{tasaBrl > 0 ? reales(aReal(totalNeto, tasaBrl)) : '—'}</td>}
          </tr></tfoot>
        </table>
      </div>
    </Modal>
  );
}

/* ───────── Liquidación / pago extraordinario (incluye renuncia) ───────── */
function LiquidacionModal({ empresa, actor, actorName, onClose, onSaved }: {
  empresa: Empresa;
  actor: string; actorName: string | null; onClose: () => void; onSaved: () => void;
}) {
  const [personal, setPersonal] = useState<Personal[]>([]);
  const [anticipos, setAnticipos] = useState<AnticipoPrestamo[]>([]);
  const [personaId, setPersonaId] = useState('');
  const [montoStr, setMontoStr] = useState('');
  const [concepto, setConcepto] = useState('');
  const [tasa, setTasa] = useState(0);
  const [deduc, setDeduc] = useState<Record<string, string>>({});
  const [darBaja, setDarBaja] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getTasaHoy().then((t) => { if (t.usd != null) setTasa(t.usd); }).catch(() => {});
    Promise.all([listPersonal(true, empresa), listAnticiposActivos(empresa)]).then(([ps, as]) => { setPersonal(ps); setAnticipos(as); }).catch(() => {});
  }, []);

  const persona = personal.find((p) => p.id === personaId) ?? null;
  const ants = anticipos.filter((a) => a.personal_id === personaId);
  const monto = round2(Number(montoStr) || 0);
  const deducciones: DeduccionRef[] = ants
    .map((a) => ({ id: a.id, tipo: a.tipo, monto: round2(Math.min(Number(deduc[a.id]) || 0, Number(a.saldo))) }))
    .filter((d) => d.monto > 0);
  const deducTotal = round2(deducciones.reduce((s, d) => s + d.monto, 0));
  const neto = round2(monto - deducTotal);

  async function guardar() {
    setError(null);
    if (!persona) { setError('Elegí el trabajador.'); return; }
    if (monto <= 0) { setError('Indicá el monto del pago.'); return; }
    if (neto < 0) { setError('Las deducciones no pueden superar el monto.'); return; }
    setSaving(true);
    try {
      const per = await cargarNomina({
        empresa,
        tipo: 'liquidacion', dias_base: 0, tasa_bcv: tasa || null,
        // Nombre armado por el sistema: es de una sola persona, y el concepto
        // que se escribió arriba es justo lo que la distingue de otra suya.
        nombre: `Liquidación · ${`${persona.nombre} ${persona.apellido ?? ''}`.trim()}${concepto.trim() ? ` · ${concepto.trim()}` : ''}`,
        notas: concepto.trim() ? `Liquidación: ${concepto.trim()}` : 'Liquidación / pago extraordinario',
        renglones: [{
          personal_id: persona.id,
          nombre: `${persona.nombre} ${persona.apellido}`.trim(),
          cargo: persona.cargo ?? null, departamento: persona.departamento ?? null,
          sueldo_base_mensual: 0, dias_trabajados: 0, asignaciones: monto, deducciones,
        }],
        actorEmail: actor, actorName,
      });
      if (darBaja) await setPersonalActivo(persona.id, false).catch(() => {});
      notify(`Liquidación ${per.codigo} cargada · ${persona.nombre} · ${money(per.total_usd)}${darBaja ? ' · trabajador dado de baja' : ''}`, 'success', { link: '#/app/tesoreria' });
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar la liquidación'); setSaving(false); }
  }

  return (
    <Modal title="Liquidación / pago extraordinario" size="lg" onClose={() => !saving && onClose()} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" onClick={guardar} disabled={saving}>{saving ? 'Cargando…' : `Cargar · ${money(neto)}`}</button>
      </>
    }>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}
      <p className="hint muted" style={{ marginTop: 0, fontSize: '.86rem' }}>
        Pago único (renuncia, despido, bono especial). Se carga como nómina de una persona y <strong>Tesorería lo paga</strong> igual que el resto.
      </p>
      <div className="form-grid">
        <div className="form-row">
          <label>Trabajador</label>
          <select className="select" value={personaId} onChange={(e) => setPersonaId(e.target.value)} required>
            <option value="">— elegir —</option>
            {personal.map((p) => <option key={p.id} value={p.id}>{p.nombre} {p.apellido}</option>)}
          </select>
        </div>
        <div className="form-row"><label>Monto del pago (USD)</label><input className="input mono" type="number" min={0} step="any" value={montoStr} onChange={(e) => setMontoStr(e.target.value)} placeholder="0,00" /></div>
        <div className="form-row" style={{ gridColumn: '1 / -1' }}><label>Concepto</label><input className="input" value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Liquidación por renuncia, vacaciones pendientes, etc." /></div>
      </div>

      {persona && ants.length > 0 && (
        <div className="card" style={{ marginTop: '.6rem', padding: '.6rem' }}>
          <div className="muted" style={{ fontSize: '.78rem', marginBottom: '.3rem' }}>Saldar anticipos / préstamos pendientes (opcional)</div>
          {ants.map((a) => (
            <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: '.4rem', marginBottom: '.25rem' }}>
              <span className="badge" style={{ fontSize: '.7rem' }}>{a.tipo === 'anticipo' ? 'Anticipo' : 'Préstamo'}</span>
              <input className="input mono" type="number" min={0} max={Number(a.saldo)} step="any" value={deduc[a.id] ?? ''} onChange={(e) => setDeduc((m) => ({ ...m, [a.id]: e.target.value }))} placeholder="0,00" style={{ width: 110, textAlign: 'right' }} />
              <span className="muted" style={{ fontSize: '.78rem' }}>de {money(a.saldo)} pendiente{a.motivo ? ` · ${a.motivo}` : ''}</span>
            </div>
          ))}
        </div>
      )}

      <div className="card" style={{ marginTop: '.6rem', padding: '.6rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
        <div style={{ fontSize: '.86rem' }}>
          Monto <strong className="mono">{money(monto)}</strong> − deducciones <strong className="mono">{money(deducTotal)}</strong> = <strong className="mono" style={{ color: 'var(--success)' }}>Neto {money(neto)}</strong>
          {tasa > 0 && <span className="muted"> · ≈ {bs(round2(neto * tasa))}</span>}
        </div>
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginTop: '.6rem', fontSize: '.88rem' }}>
        <input type="checkbox" checked={darBaja} onChange={(e) => setDarBaja(e.target.checked)} />
        Dar de baja al trabajador (renuncia / desincorporación) — deja de aparecer en la nómina.
      </label>
    </Modal>
  );
}

/* ───────── Detalle de una nómina (renglones) ───────── */
function NominaDetalleModal({ periodo, empresa, permiteAbonos, onClose }: { periodo: NominaPeriodoResumen; empresa: Empresa; permiteAbonos: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<NominaRenglon[]>([]);
  const [loading, setLoading] = useState(true);
  const [personas, setPersonas] = useState<Personal[] | null>(null);
  const [verAbonos, setVerAbonos] = useState(false);
  const cedulas = Object.fromEntries((personas ?? []).map((p) => [p.id, p.cedula]));
  /** Los que SÍ se van a imprimir. Arrancan todos marcados: lo normal es
      imprimir el lote entero y sacar alguno, no ir marcando de a uno. */
  const [marcados, setMarcados] = useState<Set<string>>(new Set());

  useEffect(() => {
    listRenglones(periodo.id)
      .then((rs) => { setRows(rs); setMarcados(new Set(rs.map((r) => r.id))); })
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [periodo.id]);
  useEffect(() => { listPersonal(false, empresa).then(setPersonas).catch(() => setPersonas([])); }, [empresa]);

  const grupos = useMemo(() => agruparRecibosPorFecha(rows), [rows]);
  const aImprimir = useMemo(() => seleccionados(grupos, marcados), [grupos, marcados]);

  async function imprimir(lote: NominaRenglon[]) {
    try {
      const { verNominaRecibosPdf } = await import('./nominaReciboPdf');
      await verNominaRecibosPdf(lote, { periodo, cedulas });
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'); }
  }

  return (
    <Modal title={`Nómina · ${nombreNomina(periodo)}`} size="xl" onClose={onClose} footer={
      <>
        {permiteAbonos && <button className="btn btn-ghost" onClick={() => setVerAbonos(abierto => !abierto)} disabled={!rows.length || personas === null}>
          {verAbonos ? 'Ocultar datos bancarios' : 'Datos bancarios · CSV / TXT'}
        </button>}
        <button className="btn btn-primary" onClick={() => void imprimir(aImprimir)} disabled={!aImprimir.length}>
          {loading ? 'Imprimir recibos' : `🖨 Imprimir ${aImprimir.length} trabajador${aImprimir.length === 1 ? '' : 'es'} · 2 recibos c/u`}
        </button>
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      </>
    }>
      <div className="muted" style={{ marginBottom: '.5rem', fontSize: '.85rem' }}>
        <span className="mono">{periodo.codigo}</span>
        {periodo.periodo_desde ? ` · ${periodo.periodo_hasta && periodo.periodo_hasta !== periodo.periodo_desde ? `${date(periodo.periodo_desde)} → ${date(periodo.periodo_hasta)}` : date(periodo.periodo_desde)}` : ''}
        {' · '}{periodo.pagados}/{periodo.total_renglones} pagados · Total <strong className="mono">{money(periodo.total_usd)}</strong>
        {periodo.tasa_bcv ? ` · BCV ${bs(periodo.tasa_bcv)}` : ''}
        {periodo.tasa_brl ? ` · Real: 1 $ = R$ ${tasaRealTexto(periodo.tasa_brl)}` : ''}
      </div>
      {permiteAbonos && verAbonos && personas && <DescargarAbonosRrhh codigo={periodo.codigo} tasa={periodo.tasa_bcv}
        renglones={rows} personas={personas} cuentaNomina={p => leerFichaBancaria(p.datos_pago).cuenta_nomina} />}
      {estaCerrada(periodo) && (
        <div className="card" style={{ borderColor: 'var(--success)', padding: '.55rem .75rem', marginBottom: '.6rem', fontSize: '.86rem' }}>
          🔒 <strong>Nómina cerrada:</strong> se pagó en su totalidad y ya no se modifica (ni el período ni sus renglones). Solo se consulta e imprime.
        </div>
      )}

      <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.6rem' }}>
        <span className="muted" style={{ fontSize: '.78rem' }}>Se imprimen los marcados:</span>
        <button className="btn btn-sm btn-ghost" onClick={() => setMarcados(new Set(rows.map((r) => r.id)))} disabled={!rows.length}>Marcar todos</button>
        <button className="btn btn-sm btn-ghost" onClick={() => setMarcados(new Set())} disabled={!marcados.size}>Desmarcar todos</button>
      </div>

      {loading && <CargaModulo tipo="tabla" etiqueta={"Cargando…"} />}
      {!loading && !rows.length && <EmptyState message="Esta nómina no tiene renglones" icon="📋" />}

      {/* Un bloque por día de pago. Lo que todavía no se pagó queda al final. */}
      <div style={{ maxHeight: 440, overflowY: 'auto' }}>
        {!loading && grupos.map((g) => {
          const estado = estadoDelGrupo(g, marcados);
          return (
            <div key={g.fecha || 'sin-pagar'} className="card" style={{ padding: '.5rem .6rem', marginBottom: '.6rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', marginBottom: '.4rem' }}>
                <input type="checkbox"
                  checked={estado === 'todos'}
                  ref={(el) => { if (el) el.indeterminate = estado === 'algunos'; }}
                  onChange={() => setMarcados(alternarGrupo(g, marcados))} />
                <strong style={{ fontSize: '.85rem' }}>{etiquetaGrupo(g.fecha, date)}</strong>
                <span className="muted" style={{ fontSize: '.78rem' }}>
                  {g.renglones.length} trabajador{g.renglones.length === 1 ? '' : 'es'} · 2 recibos c/u · <span className="mono">{money(g.totalUsd)}</span>
                </span>
              </label>
              <div className="table-wrap">
                <table className="table" style={{ fontSize: '.8rem' }}>
                  <thead><tr><th style={{ width: 32 }}></th><th>Trabajador</th><th style={{ textAlign: 'right' }}>Días</th><th style={{ textAlign: 'right' }}>Bruto</th><th style={{ textAlign: 'right' }}>Deduc.</th><th style={{ textAlign: 'right' }}>Neto</th><th style={{ textAlign: 'center' }}>Estado</th><th>Pago</th><th style={{ textAlign: 'center' }}>Recibo</th></tr></thead>
                  <tbody>
                    {g.renglones.map((r) => (
                      <tr key={r.id} style={{ opacity: marcados.has(r.id) ? 1 : .5 }}>
                        <td style={{ textAlign: 'center' }}>
                          <input type="checkbox" checked={marcados.has(r.id)}
                            onChange={() => setMarcados(alternarUno(r.id, marcados))}
                            aria-label={`Imprimir los dos recibos de ${r.nombre}`} />
                        </td>
                        <td>{r.nombre}<div className="muted" style={{ fontSize: '.7rem' }}>{r.departamento || ''}</div></td>
                        <td className="mono" style={{ textAlign: 'right' }}>{r.dias_trabajados}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{money(r.salario_bruto)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{money(round2((Number(r.deduc_anticipos) || 0) + (Number(r.deduc_prestamos) || 0)))}</td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(r.neto_usd)}</td>
                        <td style={{ textAlign: 'center' }}><span className="badge" style={{ color: r.estado === 'pagada' ? 'var(--success)' : 'var(--warning)' }}>{r.estado === 'pagada' ? 'Pagada' : 'Por pagar'}</span></td>
                        <td className="muted">{r.pagada_en ? `${dateTime(r.pagada_en)}${r.moneda_pago ? ` · ${r.moneda_pago}` : ''}` : '—'}</td>
                        <td style={{ textAlign: 'center' }}><button className="btn btn-sm btn-ghost" onClick={() => void imprimir([r])} title="Ver los dos recibos de esta persona (pago en Bs y bonificación en $)">📄</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ textAlign: 'right', marginTop: '.35rem' }}>
                <button className="btn btn-sm btn-ghost" onClick={() => void imprimir(g.renglones)}>
                  🖨 Imprimir este día ({g.renglones.length})
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
