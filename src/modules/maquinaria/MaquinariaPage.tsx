import { CargaEnLinea, CargaModulo } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useRealtime } from '@/shared/lib/useRealtime';
import { EmptyState } from '@/shared/ui/EmptyState';
import { useSession } from '@/modules/auth/authStore';
import { num as fmtNum } from '@/shared/lib/format';
import { norm } from '@/shared/lib/texto';
import { ConfirmDialog } from '@/shared/ui/Modal';
import { VistaPrevia, Dato } from '@/shared/ui/VistaPrevia';
import { toast } from '@/shared/ui/Toast';
import { MaquinariaCatalogoModal } from './MaquinariaCatalogoModal';
import { EquipoFormModal } from './EquipoFormModal';
import { ResumenMaquinariaModal } from './ResumenMaquinariaModal';
import { ExportarEquiposModal } from './ExportarEquiposModal';
import { CorreoReporteModal } from '@/shared/ui/CorreoReporteModal';
import { listEquipos, reiniciarMantenimientoDeEquipo, type MaquinariaEquipo } from './maquinariaEquipos.repository';
import { listCatalogos } from '@/modules/combustible/tanques.repository';
import { enviarEquiposPorCorreo } from './maquinariaReportes';
import {
  BUCKETS_FLOTA, CLASES_EQUIPO, ESTADOS_EQUIPO, estadoEfectivo, claseEquipo, avisoServicio, avisoMasUrgente, coincideEquipo, frecuenciaHrs,
  type AvisoServicio, type BucketFlota, type ClaseEquipo, type EstadoEquipo,
} from './flota';
import { AlertasMantenimientoBanner, type EquipoConAviso } from './AlertasMantenimiento';
import { EntregasAlmacenAviso } from './EntregasAlmacenPanel';
import { ordenesAbiertasPorEquipo, fotosDeEquipos, lecturasVigentesPorEquipo, type LecturaVigente } from './flota.repository';
import { FlotaNav } from './FlotaNav';
import { BarraServicio } from './ServicioMantenimientoPage';
import { BitacoraModal } from './BitacoraModal';
import { AccionConEquipo } from './AccionConEquipo';

interface InfoEquipo {
  estado: EstadoEquipo;
  clase: ClaseEquipo;
  horometro: number | null;
  km: number | null;
  avisoH: AvisoServicio | null;
  avisoK: AvisoServicio | null;
  aviso: AvisoServicio | null;
}

/**
 * Catálogo de Control de Maquinaria y Vehículos (Flota y Servicio, 09/10/2026).
 * Arriba la franja de flota (Operativas · Averiadas · En taller · En espera ·
 * Retiradas) que también filtra; luego búsqueda sin acentos, clase, propietario y
 * tipo. Cada fila abre el expediente del equipo, donde están las acciones.
 */
export function MaquinariaPage() {
  const { can, appUser } = usePermissions();
  const { user } = useSession();
  const navigate = useNavigate();
  const canWrite = can('maquinaria', 'escritura');
  const actor = user?.email ?? 'sistema';
  const actorName = appUser?.nombre ?? null;

  const [equipos, setEquipos] = useState<MaquinariaEquipo[]>([]);
  const [lecturas, setLecturas] = useState<Map<string, LecturaVigente>>(new Map()); // contador vigente por equipo
  const [ordenesAbiertas, setOrdenesAbiertas] = useState<Map<string, number>>(new Map());
  const [fotos, setFotos] = useState<Map<string, string>>(new Map());
  // GT-INT-15 · Valores vigentes del catalogo de Combustible, para detectar fichas que
  // quedaron apuntando a un nombre renombrado (vinculo roto = alerta apagada en silencio).
  const [combEquipos, setCombEquipos] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [filtro, setFiltro] = useState('');
  const [bucket, setBucket] = useState<BucketFlota | null>(null);
  const [clase, setClase] = useState<ClaseEquipo | 'todos'>('todos');
  const [propietario, setPropietario] = useState('');
  const [tipo, setTipo] = useState('');

  const [catalogoOpen, setCatalogoOpen] = useState(false);
  const [resumenOpen, setResumenOpen] = useState(false);
  const [exportarOpen, setExportarOpen] = useState<'pdf' | 'xlsx' | null>(null);
  const [correoOpen, setCorreoOpen] = useState(false);
  const [nuevo, setNuevo] = useState(false);
  const [nuevaOrdenEq, setNuevaOrdenEq] = useState<MaquinariaEquipo | null>(null);
  const [bitacoraEq, setBitacoraEq] = useState<MaquinariaEquipo | null>(null);
  const [reiniciarEq, setReiniciarEq] = useState<{ e: MaquinariaEquipo; info: InfoEquipo } | null>(null);

  const cargar = useCallback(async () => {
    try {
      const [eqs, lecs, cats, abiertas, fts] = await Promise.all([
        listEquipos(),
        lecturasVigentesPorEquipo().catch(() => new Map<string, LecturaVigente>()),
        listCatalogos().catch(() => []),
        ordenesAbiertasPorEquipo().catch(() => new Map<string, number>()),
        fotosDeEquipos().catch(() => []),
      ]);
      setEquipos(eqs);
      setLecturas(lecs);
      setOrdenesAbiertas(abiertas);
      const fm = new Map<string, string>();
      for (const f of fts) if (!fm.has(f.equipo_id)) fm.set(f.equipo_id, f.url);
      setFotos(fm);
      setCombEquipos(cats.filter((c) => c.tipo === 'equipo').map((c) => c.valor));
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  // También vigila los movimientos de combustible (horómetro vigente) y las órdenes de servicio.
  useRealtime(['maquinaria_equipos', 'maquinaria_catalogos', 'maquinaria_mantenimientos', 'maquinaria_documentos', 'maquinaria_ordenes_servicio', 'combustible_tanque_movimientos', 'combustible_vehiculos', 'maquinaria_lecturas'], () => { void cargar(); });

  // Estado, clase y aviso de servicio por equipo. Las lecturas vigentes (horómetro y
  // kilometraje) se traen de Combustible por el equipo vinculado (combustible_equipo);
  // el horómetro cae a la bitácora si no hay dato de Combustible. El aviso salta si
  // faltan ≤ 10% del intervalo (horas o km) o ya se pasó — la misma regla de siempre.
  // En horas, los equipos sin frecuencia cargada usan la de la empresa (250 h, 26/10/2026).
  const info = useMemo(() => {
    const m = new Map<string, InfoEquipo>();
    for (const e of equipos) {
      // Contador vigente unificado: Combustible, Maquinaria y bitácora (el mismo del surtidor).
      const lec = lecturas.get(e.id);
      const horo = lec?.horometro ?? null;
      const km = lec?.kilometraje ?? null;
      const avisoH = avisoServicio(frecuenciaHrs(e), horo, e.mantenimiento_base_hrs, 'h');
      const avisoK = avisoServicio(e.mantenimiento_cada_km, km, e.mantenimiento_base_km, 'km');
      const aviso = avisoMasUrgente(avisoH, avisoK);
      m.set(e.id, { estado: estadoEfectivo(e), clase: claseEquipo(e), horometro: horo, km, avisoH, avisoK, aviso });
    }
    return m;
  }, [equipos, lecturas]);

  async function confirmarReinicio(e: MaquinariaEquipo) {
    try {
      const { horas, km } = await reiniciarMantenimientoDeEquipo(e.id);
      const partes = [horas != null ? `${fmtNum(horas)} h` : null, km != null ? `${fmtNum(km)} km` : null].filter(Boolean);
      toast(`Mantenimiento registrado para ${e.equipo}: contador reiniciado${partes.length ? ` (${partes.join(' · ')})` : ''}.`, 'success');
      await cargar();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'No se pudo reiniciar el mantenimiento', 'error');
    }
  }

  // GT-INT-15 · Fichas que apuntan a un valor que ya no está en el catálogo de
  // Combustible: no ven su horómetro ni su gasoil, y su alerta NO suena.
  const vinculosRotos = useMemo(() => {
    if (!combEquipos.length) return [];
    const vigentes = new Set(combEquipos.map((v) => v.trim()));
    return equipos.filter((e) => {
      if (!e.activo) return false;
      const v = (e.combustible_equipo ?? '').trim();
      return !!v && !vigentes.has(v);
    });
  }, [equipos, combEquipos]);

  const filtrar = useCallback((ignorar: 'bucket' | 'tipo' | null) => equipos.filter((e) => {
    const i = info.get(e.id);
    if (!i) return false;
    const b = ESTADOS_EQUIPO[i.estado].bucket;
    if (ignorar !== 'bucket') {
      if (bucket ? b !== bucket : b === 'retiradas') return false;
    }
    if (clase !== 'todos') {
      const coincideClase = i.clase === clase || (clase === 'maquinaria' && (i.clase as string) === 'equipo');
      if (!coincideClase) return false;
    }
    if (propietario && (e.propietario ?? '') !== propietario) return false;
    if (ignorar !== 'tipo' && tipo && norm(e.tipo) !== norm(tipo)) return false;
    return coincideEquipo(e, filtro);
  }), [equipos, info, bucket, clase, propietario, tipo, filtro]);

  const lista = useMemo(() => filtrar(null), [filtrar]);
  const baseFlota = useMemo(() => filtrar('bucket'), [filtrar]);
  const baseTipos = useMemo(() => filtrar('tipo'), [filtrar]);
  const disponibles = baseFlota.filter((e) => info.get(e.id)?.estado !== 'retirada').length;
  // Equipos activos (no retirados) con el servicio PRÓXIMO o VENCIDO, para el banner de
  // alertas (26/10/2026). La lectura va en la unidad del aviso más urgente (horas o km).
  const alertas = useMemo<EquipoConAviso[]>(() => {
    const out: EquipoConAviso[] = [];
    for (const e of equipos) {
      if (!e.activo) continue;
      const i = info.get(e.id);
      if (!i || i.estado === 'retirada' || !i.aviso || i.aviso.nivel === 'ok') continue;
      out.push({ equipo: e, aviso: i.aviso, lectura: i.aviso.unidad === 'h' ? i.horometro : i.km });
    }
    return out;
  }, [equipos, info]);

  const propietarios = useMemo(
    () => [...new Set(equipos.map((e) => e.propietario).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'es')),
    [equipos],
  );
  const tipos = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of baseTipos) {
      const t = e.tipo?.trim().toUpperCase();
      if (t) m.set(t, (m.get(t) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [baseTipos]);

  // Agrupado por propietario.
  const grupos = useMemo(() => {
    const g = new Map<string, MaquinariaEquipo[]>();
    for (const e of lista) {
      const k = e.propietario?.trim() || 'Sin propietario';
      const arr = g.get(k) ?? [];
      arr.push(e);
      g.set(k, arr);
    }
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [lista]);

  const etiquetaBotonNuevo = useMemo(() => {
    if (clase === 'moto') return '+ Nueva moto';
    if (clase === 'lancha') return '+ Nueva lancha';
    if (clase === 'vehiculo') return '+ Nuevo vehículo';
    if (clase === 'maquinaria') return '+ Nueva maquinaria';
    return '+ Nuevo equipo';
  }, [clase]);

  return (
    <div className="flo">
      <FlotaNav />
      <div className="page-head">
        <div>
          <h1 className="flo-h1">🚜 Control de Maquinaria y Vehículos</h1>
          <p className="flo-sub">{loading ? <CargaEnLinea etiqueta="Cargando total de la flota…" /> : `${disponibles} equipo(s) en la flota disponible · toca un equipo para abrir su expediente`}</p>
        </div>
        <div className="actions" style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
          {canWrite && <button className="btn btn-primary" onClick={() => setNuevo(true)}>{etiquetaBotonNuevo}</button>}
          <button className="btn btn-ghost" onClick={() => setResumenOpen(true)}>📊 Resumen</button>
          <button className="btn btn-ghost" onClick={() => setCatalogoOpen(true)}>🏷 Catálogo</button>
          <button className="btn btn-ghost" disabled={!lista.length} onClick={() => setExportarOpen('pdf')}>↓ PDF</button>
          <button className="btn btn-ghost" disabled={!lista.length} onClick={() => setExportarOpen('xlsx')}>↓ Excel</button>
          <button className="btn btn-ghost" disabled={!lista.length} onClick={() => setCorreoOpen(true)}>✉ Correo</button>
        </div>
      </div>

      {/* Alertas de mantenimiento (como el «Dinero por entrar» de Acopio): equipos con servicio
          próximo o vencido; al tocarlo se ven y se responden (26/10/2026). */}
      {/* 12-11-2026: entregas del almacén para mantenimiento que faltan por registrar. */}
      <EntregasAlmacenAviso canWrite={canWrite} />
      <AlertasMantenimientoBanner items={alertas} actor={actor} actorName={actorName} canWrite={canWrite} onChanged={() => void cargar()} />

      <div className="flo-fleet" role="group" aria-label="Filtrar por estado">
        {BUCKETS_FLOTA.map((b) => {
          const n = baseFlota.filter((e) => ESTADOS_EQUIPO[info.get(e.id)?.estado ?? 'operativa'].bucket === b.id).length;
          return (
            <button key={b.id} type="button" className={`tone-${b.tono}`} aria-pressed={bucket === b.id}
              onClick={() => setBucket(bucket === b.id ? null : b.id)}>
              <strong>{loading ? <CargaEnLinea etiqueta="Cargando cantidad de equipos…" /> : n}</strong><span>{b.icon} {b.label}</span>
            </button>
          );
        })}
      </div>

      {vinculosRotos.length > 0 && (
        <div className="aviso danger" style={{ marginBottom: '.6rem' }}>
          <span className="aviso-icono">🔗</span>
          <div>
            <strong>{vinculosRotos.length} equipo(s) desvinculados de Combustible.</strong>{' '}
            Su ficha apunta a un nombre que ya no está en el catálogo — casi siempre porque lo
            renombraron. Mientras siga así, <strong>no ven su horómetro ni su gasoil y su alerta de
            mantenimiento no suena</strong>. Abre cada equipo y elige de nuevo el equipo de Combustible:
            <ul style={{ margin: '.4rem 0 0', paddingLeft: '1.1rem' }}>
              {vinculosRotos.map((e) => (
                <li key={e.id}><Link to={`/app/maquinaria/equipo/${e.id}`}><strong>{e.equipo}</strong></Link> → apunta a «{e.combustible_equipo}»</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="flo-filtros">
        <div className="fila">
          <input className="input flo-buscar" type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)}
            placeholder="🔍 Buscar equipo, marca, serial, placa, ubicación…" aria-label="Buscar equipo" />
          <div className="flo-seg" role="group" aria-label="Clase de equipo">
            <button type="button" aria-pressed={clase === 'todos'} onClick={() => setClase('todos')}>Todos</button>
            {CLASES_EQUIPO.map((c) => <button key={c.id} type="button" aria-pressed={clase === c.id} onClick={() => setClase(c.id)}>{c.icon} {c.label}</button>)}
          </div>
          {propietarios.length > 1 && (
            <select className="select" value={propietario} onChange={(e) => setPropietario(e.target.value)} aria-label="Propietario" style={{ maxWidth: '100%' }}>
              <option value="">Todos los propietarios</option>
              {propietarios.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          )}
        </div>
        {tipos.length > 1 && (
          <div className="flo-pills" role="group" aria-label="Tipo de equipo">
            {tipos.map(([t, n]) => (
              <button key={t} type="button" className="flo-pill" aria-pressed={tipo === t} onClick={() => setTipo(tipo === t ? '' : t)}>{t}<span className="n">{n}</span></button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <CargaModulo tipo="tarjetas" etiqueta={"Cargando…"} />
      ) : !lista.length ? (
        <EmptyState message={equipos.length ? 'Sin resultados con estos filtros.' : 'Aún no hay equipos registrados.'} icon="🔎" />
      ) : grupos.map(([g, eqs]) => (
        <div key={g}>
          <div className="flo-grupo"><span>🏢 {g}</span><span className="n">{eqs.length}</span></div>
          <div className="flo-lista">
            {eqs.map((e) => {
              const i = info.get(e.id);
              if (!i) return null;
              const st = ESTADOS_EQUIPO[i.estado];
              const foto = fotos.get(e.id);
              const nOrd = ordenesAbiertas.get(e.id) ?? 0;
              const notaClase = i.estado === 'averiada' ? '' : i.estado === 'espera' ? 'wait' : 'warn';
              const cl = CLASES_EQUIPO.find((c) => c.id === i.clase);
              const alerta = !!i.aviso && i.aviso.nivel !== 'ok' && i.estado !== 'retirada';
              return (
                <div key={e.id} className={`flo-row${alerta ? ' alerta' : ''}${e.activo ? '' : ' inactivo'}`} style={{ cursor: 'default' }}>
                  <div className="flo-thumb" style={{ cursor: 'pointer' }} onClick={() => navigate(`/app/maquinaria/equipo/${e.id}`)} title="Abrir expediente del equipo">
                    {foto ? <img src={foto} alt="" loading="lazy" /> : <span aria-hidden="true">{cl?.icon ?? '🚜'}</span>}
                  </div>
                  <div className="flo-main">
                    <div className="flo-top">
                      <Link to={`/app/maquinaria/equipo/${e.id}`} className="flo-code" title="Abrir expediente del equipo">{e.equipo}</Link>
                      {e.tipo && <span className="flo-tipo">{e.tipo}</span>}
                    </div>
                    <div className="flo-subl">{[e.marca, e.modelo, e.placa || e.serial].filter(Boolean).join(' · ') || '—'}</div>
                    {i.estado !== 'operativa' && e.estado_nota && <div className={`flo-nota ${notaClase}`}>{e.estado_nota}</div>}
                    <div className="flo-meta">
                      <span className={`flo-chip tone-${st.tono}`}>{st.icon} {st.label}</span>
                      {e.encargado_responsable && <span>👤 {e.encargado_responsable}</span>}
                      {e.ubicacion && <span>📍 {e.ubicacion}</span>}
                      {nOrd > 0 && <Link to={`/app/maquinaria/equipo/${e.id}?tab=servicios`} style={{ textDecoration: 'none' }}>🧾 {nOrd} orden(es)</Link>}
                      {(i.horometro != null || i.km != null) && (
                        <span>⏱️ {[i.horometro != null ? `${fmtNum(i.horometro)} h` : null, i.km != null ? `${fmtNum(i.km)} km` : null].filter(Boolean).join(' · ')}</span>
                      )}
                    </div>

                    {/* Barra de mantenimiento por horas o km visible directo en el catálogo */}
                    {(e.mantenimiento_cada_hrs || i.horometro != null || e.mantenimiento_cada_km || i.km != null) && (
                      <div className="flo-mant-barras" style={{ margin: '.35rem 0' }}>
                        {(e.mantenimiento_cada_hrs || i.horometro != null) && (
                          <BarraServicio aviso={i.avisoH} cada={frecuenciaHrs(e)} etiqueta="Horas" />
                        )}
                        {(e.mantenimiento_cada_km || i.km != null) && (
                          <BarraServicio aviso={i.avisoK} cada={e.mantenimiento_cada_km} etiqueta="Kilometraje" />
                        )}
                      </div>
                    )}

                    {/* Puro botón: acciones directas y táctiles para operarios y mecánicos */}
                    <div className="flo-orden-foot" style={{ marginTop: '.35rem' }}>
                      <button type="button" className="btn btn-sm" onClick={() => setBitacoraEq(e)} title="Ver bitácora de lecturas y mantenimientos">
                        📒 Bitácora
                      </button>
                      <Link className="btn btn-sm" to={`/app/maquinaria/equipo/${e.id}`} title="Abrir expediente completo">
                        📂 Expediente
                      </Link>
                      {canWrite && e.activo && (
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => setNuevaOrdenEq(e)} title="Crear orden de servicio">
                          🔧 Nueva orden
                        </button>
                      )}
                      {canWrite && e.activo && alerta && (
                        <button type="button" className="btn btn-sm btn-success" onClick={() => setReiniciarEq({ e, info: i })} title="Marcar mantenimiento hecho y reiniciar contador">
                          ✔ Mantt. hecho
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {catalogoOpen && <MaquinariaCatalogoModal canWrite={canWrite} onClose={() => setCatalogoOpen(false)} />}
      {resumenOpen && <ResumenMaquinariaModal equipos={equipos.filter((e) => e.activo)} onClose={() => setResumenOpen(false)} />}
      {nuevo && (
        <EquipoFormModal
          equipo={null}
          actor={actor}
          claseInicial={clase !== 'todos' ? clase : null}
          tipoInicial={tipo || (clase === 'lancha' ? 'LANCHA' : clase === 'moto' ? 'MOTO' : clase === 'vehiculo' ? 'VEHÍCULO' : null)}
          onClose={() => setNuevo(false)}
          onSaved={cargar}
        />
      )}
      {exportarOpen && (
        <ExportarEquiposModal
          equipos={lista}
          total={disponibles}
          fotosMap={fotos}
          contextoMap={new Map(
            lista.map((e) => {
              const inf = info.get(e.id);
              return [
                e.id,
                {
                  estado: inf?.estado,
                  horometro: inf?.horometro ?? null,
                  avisoServicio: inf?.aviso
                    ? `${inf.aviso.nivel === 'vencido' ? '⛔ Vencido' : inf.aviso.nivel === 'proximo' ? '⚠️ Próximo' : '🟢 Al día'} (${fmtNum(Math.abs(inf.aviso.restante))} ${inf.aviso.unidad})`
                    : null,
                },
              ];
            })
          )}
          formatoInicial={exportarOpen}
          onClose={() => setExportarOpen(null)}
        />
      )}
      {nuevaOrdenEq && (
        <AccionConEquipo accion="orden" equipos={equipos} equipoInicial={nuevaOrdenEq.id} onClose={() => setNuevaOrdenEq(null)} onDone={() => void cargar()} />
      )}
      {bitacoraEq && (
        <BitacoraModal equipo={bitacoraEq} canWrite={canWrite} actor={actor} actorName={actorName} onClose={() => setBitacoraEq(null)} />
      )}
      {reiniciarEq && (
        <ConfirmDialog
          title="Mantenimiento hecho"
          confirmText="Reiniciar contador"
          message="Se marca el mantenimiento como realizado: el contador de horas/km vuelve a empezar desde la lectura vigente."
          preview={
            <VistaPrevia titulo="Base nueva">
              <Dato label="Equipo">{reiniciarEq.e.equipo}</Dato>
              <Dato label="Horómetro">{reiniciarEq.info.horometro != null ? `${fmtNum(reiniciarEq.info.horometro)} h` : undefined}</Dato>
              <Dato label="Kilometraje">{reiniciarEq.info.km != null ? `${fmtNum(reiniciarEq.info.km)} km` : undefined}</Dato>
            </VistaPrevia>
          }
          onCancel={() => setReiniciarEq(null)}
          onConfirm={() => {
            const r = reiniciarEq;
            setReiniciarEq(null);
            void confirmarReinicio(r.e);
          }}
        />
      )}
      {correoOpen && (
        <CorreoReporteModal
          titulo="Enviar Control de Maquinaria y Vehículos"
          descripcion={`Se enviará el PDF con ${lista.length} equipo(s).`}
          defaultEmail={actor}
          onEnviar={async (emails) => (await enviarEquiposPorCorreo(lista, emails)).destinatarios}
          onClose={() => setCorreoOpen(false)}
        />
      )}
    </div>
  );
}
