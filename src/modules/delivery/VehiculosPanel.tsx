/* ============================================================
   MGG · Delivery · administración de vehículos (09-12-2026)

   El engranaje vive en la PANTALLA de Delivery, no en la barra lateral:
   abre este panel/drawer secundario para administrar el catálogo sin salir
   del despacho. También contiene el selector de «Vehículo actual», que solo
   deja elegir vehículos disponibles (sin pedido en curso).
   ============================================================ */
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from '@/shared/ui/Toast';
import { ConfirmDialog } from '@/shared/ui/Modal';
import { SearchSelect, type SearchOption } from '@/shared/ui/SearchSelect';
import { listUsuarios } from '@/modules/usuarios/usuarios.repository';
import type { Usuario } from '@/shared/lib/types';
import { CANALES_DELIVERY, type CanalDelivery, type PedidoDelivery } from './delivery';
import {
  COLORES_VEHICULO, ESTADOS_VEHICULO, ESTADOS_VEHICULO_LISTA, ICONOS_VEHICULO,
  agruparVehiculos, avisoCompatibilidad, colorVehiculo, detalleVehiculo, etiquetaVehiculo,
  iconoVehiculo, motivoNoElegible, numeroTxt,
  type EstadoVehiculo, type GrupoVehiculo, type TipoVehiculo, type VehiculoDelivery,
} from './vehiculos';
import {
  cambiarVehiculoPedido, eliminarGrupoVehiculo, eliminarTipoVehiculo, eliminarVehiculo,
  guardarGrupoVehiculo, guardarTipoVehiculo, guardarVehiculo, listRegistrosVehiculo,
  registrarVehiculo, useVehiculosDelivery,
} from './vehiculos.repository';
import { listEquipos, type MaquinariaEquipo } from '@/modules/maquinaria/maquinariaEquipos.repository';
import './deliveryPanel.css';

type TabAdmin = 'vehiculos' | 'tipos' | 'grupos';

const errMsg = (e: unknown, def: string) => (e instanceof Error ? e.message : def);
const vacio = (s: string | null | undefined) => (s ?? '').trim();

function ChipFlota({ flota }: { flota: CanalDelivery }) {
  const c = CANALES_DELIVERY[flota] ?? CANALES_DELIVERY.delivery;
  return <span className="dlv-veh-chip">{c.icono} {c.titulo}</span>;
}

function ChipEstado({ v }: { v: VehiculoDelivery }) {
  const motivo = motivoNoElegible(v);
  const est = ESTADOS_VEHICULO[v.estado] ?? ESTADOS_VEHICULO.disponible;
  return (
    <span className={`dlv-veh-estado ${motivo ? 'ocupado' : 'libre'}`}>
      {motivo ? `🚫 ${motivo}` : `● ${est.label}`}
    </span>
  );
}

/* ───────────── Drawer de administración ───────────── */

export function VehiculosDrawer({ canal, canWrite = true, onClose }: { canal: CanalDelivery; canWrite?: boolean; onClose: () => void }) {
  const { vehiculos, tipos, grupos, cargando, error, recargar } = useVehiculosDelivery();
  const [tab, setTab] = useState<TabAdmin>('vehiculos');
  const [buscar, setBuscar] = useState('');
  const [editando, setEditando] = useState<VehiculoDelivery | 'nuevo' | null>(null);
  const [registrosDe, setRegistrosDe] = useState<VehiculoDelivery | null>(null);
  const [tipoEdit, setTipoEdit] = useState<TipoVehiculo | 'nuevo' | null>(null);
  const [grupoEdit, setGrupoEdit] = useState<GrupoVehiculo | 'nuevo' | null>(null);
  const [confirmar, setConfirmar] = useState<{ tipo: 'vehiculo' | 'tipo' | 'grupo'; id: string; nombre: string } | null>(null);
  const [guardando, setGuardando] = useState(false);

  const filtrados = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    if (!q) return vehiculos;
    return vehiculos.filter((v) => [etiquetaVehiculo(v), v.placa, v.tipo_nombre, v.grupo_nombre, v.marca, v.modelo]
      .some((x) => vacio(x).toLowerCase().includes(q)));
  }, [vehiculos, buscar]);

  const gruposVista = useMemo(() => agruparVehiculos(filtrados), [filtrados]);

  async function borrar() {
    if (!confirmar) return;
    setGuardando(true);
    try {
      if (confirmar.tipo === 'vehiculo') await eliminarVehiculo(confirmar.id);
      else if (confirmar.tipo === 'tipo') await eliminarTipoVehiculo(confirmar.id);
      else await eliminarGrupoVehiculo(confirmar.id);
      toast(`${confirmar.nombre} eliminado.`, 'success');
      setConfirmar(null);
      recargar();
    } catch (e) {
      toast(errMsg(e, 'No se pudo eliminar.'), 'error');
    } finally { setGuardando(false); }
  }

  return createPortal(
    <div className="dlv-veh-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="dlv-veh-drawer" role="dialog" aria-modal="true" aria-label="Administración de vehículos">
        <div className="dlv-veh-head">
          <span className="dlv-veh-head-ico" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h11v11H3zM14 10h4l3 4v3h-7M3 17H2V9"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg></span>
          <div style={{ flex: 1 }}>
            <strong>Administración de vehículos</strong>
            <span>Segundo plano · se abre desde ⚙ en la pantalla, sin salir del despacho</span>
          </div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} title="Cerrar" aria-label="Cerrar">✕</button>
        </div>

        <div className="dlv-veh-tabs" role="tablist" aria-label="Catálogo de vehículos">
          {([['vehiculos', 'Vehículos'], ['tipos', 'Tipos'], ['grupos', 'Flotas / grupos']] as const).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>

        <div className="dlv-veh-body">
          {error && <div className="aviso warning" style={{ marginBottom: '.7rem' }}><span className="aviso-icono">⚠</span><div>{error}</div></div>}

          {tab === 'vehiculos' && (
            <>
              <div className="dlv-veh-search">
                <input className="input" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="🔎 Buscar placa, tipo o flota…" />
                {canWrite && <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditando('nuevo')}>+ Nuevo vehículo</button>}
              </div>

              {cargando ? <CargaModulo tipo="tablero" etiqueta={"Cargando catálogo…"} /> : !filtrados.length ? (
                <p className="muted">No hay vehículos {buscar.trim() ? 'que coincidan con la búsqueda' : 'en el catálogo'}.</p>
              ) : gruposVista.map((g) => (
                <div key={g.grupo} className="dlv-veh-grupo">
                  <div className="dlv-veh-grupo-titulo">
                    <span className="punto" style={{ background: g.color }} />
                    {g.grupo}
                    <span className="muted">{g.items.length}</span>
                  </div>
                  {g.items.map((v) => (
                    <div key={v.id} className="dlv-veh-row">
                      <span className="dlv-veh-ico" style={{ background: `${colorVehiculo(v)}22`, borderColor: `${colorVehiculo(v)}77` }}>
                        {iconoVehiculo(v)}
                      </span>
                      <div className="dlv-veh-tx">
                        <b>{etiquetaVehiculo(v)}</b>
                        <span>{detalleVehiculo(v) || 'Sin detalle'}</span>
                        <span className="dlv-veh-sub">
                          <ChipFlota flota={v.flota} />
                          {v.origen === 'maquinaria' && <span className="dlv-veh-chip">🔗 Maquinaria</span>}
                          {!v.activo && <span className="dlv-veh-chip">Inactivo</span>}
                        </span>
                      </div>
                      <ChipEstado v={v} />
                      <div className="dlv-veh-acc">
                        {canWrite && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRegistrosDe(v)}>Km</button>}
                        {canWrite && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditando(v)}>Editar</button>}
                        {canWrite && (
                          <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }}
                            onClick={() => setConfirmar({ tipo: 'vehiculo', id: v.id, nombre: etiquetaVehiculo(v) })}>Eliminar</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}

          {tab === 'tipos' && (
            <>
              <div className="dlv-veh-search">
                <span className="muted" style={{ flex: 1 }}>Tipos configurables sin tocar el código.</span>
                {canWrite && <button type="button" className="btn btn-primary btn-sm" onClick={() => setTipoEdit('nuevo')}>+ Nuevo tipo</button>}
              </div>
              {cargando ? <CargaModulo tipo="tabla" etiqueta="Cargando tipos de vehículo…" /> : tipos.map((t) => (
                <div key={t.id} className="dlv-veh-row">
                  <span className="dlv-veh-ico">{t.icono}</span>
                  <div className="dlv-veh-tx"><b>{t.nombre}</b><span>{t.activo ? 'Activo' : 'Inactivo'} · orden {t.orden}</span></div>
                  {canWrite && (
                    <div className="dlv-veh-acc">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTipoEdit(t)}>Editar</button>
                      <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }}
                        onClick={() => setConfirmar({ tipo: 'tipo', id: t.id, nombre: t.nombre })}>Eliminar</button>
                    </div>
                  )}
                </div>
              ))}
              {!tipos.length && !cargando && <p className="muted">Todavía no hay tipos.</p>}
            </>
          )}

          {tab === 'grupos' && (
            <>
              <div className="dlv-veh-search">
                <span className="muted" style={{ flex: 1 }}>Opcionales: un vehículo pertenece a un solo grupo o a ninguno.</span>
                {canWrite && <button type="button" className="btn btn-primary btn-sm" onClick={() => setGrupoEdit('nuevo')}>+ Nuevo grupo</button>}
              </div>
              {cargando ? <CargaModulo tipo="tabla" etiqueta="Cargando grupos de vehículos…" /> : grupos.map((g) => (
                <div key={g.id} className="dlv-veh-row">
                  <span className="dlv-veh-ico" style={{ background: `${g.color}22`, borderColor: `${g.color}77` }}>🚩</span>
                  <div className="dlv-veh-tx"><b>{g.nombre}</b><span>{g.descripcion || 'Sin descripción'} · {g.color}</span></div>
                  {canWrite && (
                    <div className="dlv-veh-acc">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGrupoEdit(g)}>Editar</button>
                      <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }}
                        onClick={() => setConfirmar({ tipo: 'grupo', id: g.id, nombre: g.nombre })}>Eliminar</button>
                    </div>
                  )}
                </div>
              ))}
              {!grupos.length && !cargando && <p className="muted">Todavía no hay grupos. Los vehículos funcionan igual sin grupo.</p>}
            </>
          )}
        </div>

        <div className="dlv-veh-foot">
          <b>Sin flotas o tipos extra todo funciona igual.</b> El icono y el color solo cambian cómo se ve el vehículo en el mapa
          y los listados; no alteran capacidad ni flujo. El enlace con Maquinaria es opcional y de solo lectura.
        </div>

        {editando && (
          <VehiculoForm
            vehiculo={editando === 'nuevo' ? null : editando}
            tipos={tipos}
            grupos={grupos}
            canal={canal}
            onClose={() => setEditando(null)}
            onSaved={() => { setEditando(null); recargar(); }}
          />
        )}
        {registrosDe && <RegistrosVehiculo vehiculo={registrosDe} onClose={() => setRegistrosDe(null)} />}
        {tipoEdit && (
          <TipoForm
            tipo={tipoEdit === 'nuevo' ? null : tipoEdit}
            onClose={() => setTipoEdit(null)}
            onSaved={() => { setTipoEdit(null); recargar(); }}
          />
        )}
        {grupoEdit && (
          <GrupoForm
            grupo={grupoEdit === 'nuevo' ? null : grupoEdit}
            onClose={() => setGrupoEdit(null)}
            onSaved={() => { setGrupoEdit(null); recargar(); }}
          />
        )}
        {confirmar && (
          <ConfirmDialog
            title={`Eliminar ${confirmar.tipo}`}
            message={`¿Eliminar «${confirmar.nombre}»? Esta acción no se puede deshacer.`}
            confirmText={guardando ? 'Eliminando…' : 'Eliminar'}
            danger
            onCancel={() => setConfirmar(null)}
            onConfirm={() => { if (!guardando) void borrar(); }}
          />
        )}
      </aside>
    </div>,
    document.body,
  );
}

/* ───────────── Selector «Vehículo actual» ───────────── */

export function CambiarVehiculoModal({ pedido, canal, canWrite = true, onClose, onCambio }: {
  pedido: PedidoDelivery;
  canal: CanalDelivery;
  canWrite?: boolean;
  onClose: () => void;
  onCambio: () => void;
}) {
  const { vehiculos, tipos, grupos, cargando, recargar } = useVehiculosDelivery(canal);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const actual = vehiculos.find((v) => v.id === pedido.vehiculo_id) ?? null;
  const requerido = pedido.tipo_requerido_nombre ?? null;

  async function elegir(v: VehiculoDelivery) {
    if (!pedido.pedido_id) {
      toast('Este pedido todavía no tiene una entrega en curso.', 'error');
      return;
    }
    setGuardando(v.id);
    try {
      await cambiarVehiculoPedido(pedido.pedido_id, v.id);
      toast(`Vehículo actual: ${etiquetaVehiculo(v)}.`, 'success');
      onCambio();
      onClose();
    } catch (e) {
      toast(errMsg(e, 'No se pudo cambiar el vehículo.'), 'error');
    } finally { setGuardando(null); }
  }

  return createPortal(
    <div className="dlv-veh-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlv-veh-modal" role="dialog" aria-modal="true" aria-label="Cambiar vehículo">
        <div className="dlv-veh-head">
          <span className="dlv-veh-head-ico">{iconoVehiculo(actual ?? { icono: null, tipo_icono: null })}</span>
          <div style={{ flex: 1 }}>
            <strong>Cambiar vehículo</strong>
            <span>{pedido.vehiculo_etiqueta ? `Actual: ${pedido.vehiculo_etiqueta}` : 'Este pedido no tiene vehículo asignado'}</span>
          </div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} title="Cerrar" aria-label="Cerrar">✕</button>
        </div>
        <div className="dlv-veh-body" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: '.6rem' }}>
            <p className="muted" style={{ margin: 0 }}>
              El cambio se aplica a <b>todos los pedidos en curso del conductor en esta flota</b>. El vehículo elegido debe estar libre. Se conservan las fotos, el chat y el historial de cada pedido.
            </p>
            {canWrite && (
              <button type="button" className="btn btn-primary btn-sm" style={{ flexShrink: 0 }} onClick={() => setCreando(true)}>
                + Nuevo vehículo
              </button>
            )}
          </div>
          {requerido && <p className="dlv-veh-aviso">El pedido pide <b>{requerido}</b>. Es un aviso, no un bloqueo.</p>}
          {cargando ? <CargaModulo tipo="tablero" etiqueta={"Cargando vehículos…"} /> : vehiculos.length === 0 ? (
            <p className="muted">No hay vehículos configurados. {canWrite ? 'Crea uno con "+ Nuevo vehículo".' : 'Créalos desde ⚙ Vehículos.'}</p>
          ) : vehiculos.map((v) => {
            const motivo = motivoNoElegible(v);
            const esActual = v.id === pedido.vehiculo_id;
            const aviso = avisoCompatibilidad(requerido, v);
            return (
              <button
                key={v.id}
                type="button"
                className={`dlv-veh-pick ${esActual ? 'actual' : ''} ${motivo ? 'bloqueado' : ''}`}
                disabled={!!motivo || !!guardando || esActual}
                onClick={() => void elegir(v)}
                title={motivo ?? (esActual ? 'Es el vehículo actual' : 'Usar este vehículo')}
              >
                <span className="dlv-veh-ico" style={{ background: `${colorVehiculo(v)}22`, borderColor: `${colorVehiculo(v)}77` }}>
                  {iconoVehiculo(v)}
                </span>
                <span className="dlv-veh-tx">
                  <b>{etiquetaVehiculo(v)}{esActual ? ' · actual' : ''}</b>
                  <span>{detalleVehiculo(v) || 'Sin detalle'}</span>
                  {aviso && <span className="dlv-veh-aviso">{aviso}</span>}
                </span>
                <span className={`dlv-veh-estado ${motivo ? 'ocupado' : 'libre'}`}>
                  {guardando === v.id ? 'Guardando…' : motivo ? motivo : esActual ? 'Actual' : '● Disponible'}
                </span>
              </button>
            );
          })}
        </div>
        {creando && (
          <VehiculoForm
            vehiculo={null}
            tipos={tipos}
            grupos={grupos}
            canal={canal}
            onClose={() => setCreando(false)}
            onSaved={() => { setCreando(false); recargar(); }}
          />
        )}
      </div>
    </div>,
    document.body,
  );
}

/* ───────────── Formularios del catálogo ───────────── */

function VehiculoForm({ vehiculo, tipos, grupos, canal, onClose, onSaved }: {
  vehiculo: VehiculoDelivery | null;
  tipos: TipoVehiculo[];
  grupos: GrupoVehiculo[];
  canal: CanalDelivery;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    flota: vehiculo?.flota ?? canal,
    tipo_id: vehiculo?.tipo_id ?? '',
    grupo_id: vehiculo?.grupo_id ?? '',
    placa: vehiculo?.placa ?? '',
    marca: vehiculo?.marca ?? '',
    modelo: vehiculo?.modelo ?? '',
    capacidad: vehiculo?.capacidad ?? '',
    icono: vehiculo?.icono ?? '',
    color: vehiculo?.color ?? '',
    etiqueta_mapa: vehiculo?.etiqueta_mapa ?? '',
    conductor_habitual_email: vehiculo?.conductor_habitual_email ?? '',
    estado: (vehiculo?.estado ?? 'disponible') as EstadoVehiculo,
    notas: vehiculo?.notas ?? '',
    origen: vehiculo?.origen ?? 'delivery',
    maquinaria_equipo_id: vehiculo?.maquinaria_equipo_id ?? '',
    activo: vehiculo?.activo ?? true,
  });
  const [equipos, setEquipos] = useState<MaquinariaEquipo[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [soloDeptoDelivery, setSoloDeptoDelivery] = useState(true);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    listEquipos().then(setEquipos).catch(() => setEquipos([]));
    listUsuarios()
      .then((us) => setUsuarios(us.filter((u) => u.estado === 'activo')))
      .catch(() => setUsuarios([]));
  }, []);

  const opcionesMaquinaria = useMemo<SearchOption[]>(() => [
    { value: '', label: 'Sin enlace (propio de Delivery)' },
    ...equipos.map((eq) => ({
      value: eq.id,
      label: eq.equipo,
      hint: [eq.placa, eq.serial, eq.tipo].filter(Boolean).join(' · ') || undefined,
      keywords: [eq.marca ?? '', eq.modelo ?? '', eq.serial ?? '', eq.tipo ?? '', eq.placa ?? ''].filter(Boolean),
    })),
  ], [equipos]);

  const esDeptoDelivery = (u: Usuario): boolean => {
    const texto = `${u.departamento ?? ''} ${u.role ?? ''}`.toLowerCase();
    return /delivery|transporte|chofer|motoriz|carga/.test(texto);
  };

  const opcionesConductores = useMemo<SearchOption[]>(() => {
    const conDepto = usuarios.filter(esDeptoDelivery);
    const base = soloDeptoDelivery && conDepto.length > 0 ? conDepto : usuarios;
    return [
      { value: '', label: 'Sin conductor habitual' },
      ...base.map((u) => {
        const nom = [u.nombre, u.apellido].filter(Boolean).join(' ').trim() || u.email;
        const depto = u.departamento?.trim() || u.role;
        return {
          value: u.email,
          label: nom,
          hint: [u.email, depto].filter(Boolean).join(' · '),
          keywords: [u.email, u.departamento ?? '', u.role ?? ''].filter(Boolean),
          group: esDeptoDelivery(u) ? 'Delivery / Transporte' : (u.departamento?.trim() || 'Otros departamentos'),
        };
      }),
    ];
  }, [usuarios, soloDeptoDelivery]);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function guardar() {
    setGuardando(true);
    try {
      await guardarVehiculo({
        id: vehiculo?.id,
        flota: form.flota,
        tipo_id: form.tipo_id || null,
        grupo_id: form.grupo_id || null,
        placa: form.placa || null,
        marca: form.marca || null,
        modelo: form.modelo || null,
        capacidad: form.capacidad || null,
        icono: form.icono || null,
        color: form.color || null,
        etiqueta_mapa: form.etiqueta_mapa || null,
        conductor_habitual_email: form.conductor_habitual_email || null,
        estado: form.estado,
        notas: form.notas || null,
        origen: form.origen,
        maquinaria_equipo_id: form.maquinaria_equipo_id || null,
        activo: form.activo,
      });
      toast(vehiculo ? 'Vehículo actualizado.' : 'Vehículo creado.', 'success');
      onSaved();
    } catch (e) {
      toast(errMsg(e, 'No se pudo guardar el vehículo.'), 'error');
    } finally { setGuardando(false); }
  }

  return (
    <div className="dlv-veh-form-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlv-veh-form">
        <div className="dlv-veh-head" style={{ padding: '.85rem 1rem' }}>
          <span className="dlv-veh-head-ico">{form.icono || '🚚'}</span>
          <div style={{ flex: 1 }}><strong>{vehiculo ? 'Editar vehículo' : 'Nuevo vehículo'}</strong><span>Catálogo propio de Delivery</span></div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <div className="dlv-veh-form-body">
          <div className="form-row">
            <label>Flota del sistema</label>
            <select className="input" value={form.flota} onChange={(e) => set('flota', e.target.value as CanalDelivery)}>
              <option value="delivery">🛵 Delivery</option>
              <option value="carga_pesada">🚚 Carga pesada</option>
            </select>
          </div>
          <div className="dlv-veh-grid2">
            <div className="form-row"><label>Tipo</label>
              <select className="input" value={form.tipo_id} onChange={(e) => set('tipo_id', e.target.value)}>
                <option value="">Sin tipo</option>
                {tipos.map((t) => <option key={t.id} value={t.id}>{t.icono} {t.nombre}</option>)}
              </select>
            </div>
            <div className="form-row"><label>Grupo / flota organizativa</label>
              <select className="input" value={form.grupo_id} onChange={(e) => set('grupo_id', e.target.value)}>
                <option value="">Sin grupo</option>
                {grupos.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
              </select>
            </div>
          </div>
          <div className="dlv-veh-grid2">
            <div className="form-row"><label>Placa</label><input className="input" value={form.placa} onChange={(e) => set('placa', e.target.value)} placeholder="AC456DE" /></div>
            <div className="form-row"><label>Capacidad (informativa)</label><input className="input" value={form.capacidad} onChange={(e) => set('capacidad', e.target.value)} placeholder="120 kg / 2 m³" /></div>
          </div>
          <div className="dlv-veh-grid2">
            <div className="form-row"><label>Marca</label><input className="input" value={form.marca} onChange={(e) => set('marca', e.target.value)} /></div>
            <div className="form-row"><label>Modelo</label><input className="input" value={form.modelo} onChange={(e) => set('modelo', e.target.value)} /></div>
          </div>
          <div className="form-row"><label>Etiqueta en el mapa</label><input className="input" value={form.etiqueta_mapa} onChange={(e) => set('etiqueta_mapa', e.target.value)} placeholder="Moto-carga 1" /></div>
          <div className="form-row"><label>Icono</label>
            <div className="dlv-veh-iconos">
              {ICONOS_VEHICULO.map((x) => (
                <button key={x.icono} type="button" className={form.icono === x.icono ? 'on' : ''} title={x.label} onClick={() => set('icono', form.icono === x.icono ? '' : x.icono)}>{x.icono}</button>
              ))}
            </div>
          </div>
          <div className="form-row"><label>Color del vehículo</label>
            <div className="dlv-veh-colores">
              {COLORES_VEHICULO.map((x) => (
                <button key={x.color} type="button" className={form.color === x.color ? 'on' : ''} title={x.label} style={{ background: x.color }} onClick={() => set('color', form.color === x.color ? '' : x.color)} />
              ))}
            </div>
          </div>
          <div className="dlv-veh-grid2">
            <div className="form-row"><label>Estado</label>
              <select className="input" value={form.estado} onChange={(e) => set('estado', e.target.value as EstadoVehiculo)}>
                {ESTADOS_VEHICULO_LISTA.map((k) => <option key={k} value={k}>{ESTADOS_VEHICULO[k].label}</option>)}
              </select>
            </div>
            <div className="form-row">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <label style={{ marginBottom: 0 }}>Conductor habitual</label>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0 6px', height: 20, fontSize: '.7rem' }}
                  onClick={() => setSoloDeptoDelivery((v) => !v)}
                  title="Cambia entre filtrar por Delivery/Transporte o ver todos los departamentos (ej. transporte-2)"
                >
                  {soloDeptoDelivery ? '🛵 Delivery / Transp. (ver todos)' : '👥 Todos los deptos.'}
                </button>
              </div>
              <SearchSelect
                options={opcionesConductores}
                value={form.conductor_habitual_email}
                onChange={(val) => set('conductor_habitual_email', val)}
                placeholder="Buscar conductor, correo o depto…"
                emptyText="Sin coincidencias (puedes escribir el correo)"
                allowCreate
                createLabel={(q) => `Usar «${q}»`}
              />
            </div>
          </div>
          <div className="form-row"><label>Enlace opcional con Maquinaria (solo lectura)</label>
            <SearchSelect
              options={opcionesMaquinaria}
              value={form.maquinaria_equipo_id}
              onChange={(id) => {
                const eq = equipos.find((x) => x.id === id);
                setForm((f) => ({
                  ...f,
                  maquinaria_equipo_id: id,
                  origen: id ? 'maquinaria' : 'delivery',
                  placa: f.placa || eq?.placa || '',
                  marca: f.marca || eq?.marca || '',
                  modelo: f.modelo || eq?.modelo || '',
                }));
              }}
              placeholder="Buscar equipo por nombre, placa, marca o código…"
              emptyText="No se encontró ningún equipo"
            />
            <small className="muted">Se copia el dato al crear; Maquinaria no se modifica.</small>
          </div>
          <div className="form-row"><label>Notas</label><textarea className="input" rows={2} value={form.notas} onChange={(e) => set('notas', e.target.value)} /></div>
          <label className="dlv-veh-check"><input type="checkbox" checked={form.activo} onChange={(e) => set('activo', e.target.checked)} /> Activo en el catálogo</label>
        </div>
        <div className="dlv-veh-form-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar vehículo'}</button>
        </div>
      </div>
    </div>
  );
}

function TipoForm({ tipo, onClose, onSaved }: { tipo: TipoVehiculo | null; onClose: () => void; onSaved: () => void }) {
  const [nombre, setNombre] = useState(tipo?.nombre ?? '');
  const [icono, setIcono] = useState(tipo?.icono ?? '🚚');
  const [orden, setOrden] = useState(String(tipo?.orden ?? 0));
  const [activo, setActivo] = useState(tipo?.activo ?? true);
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    if (!nombre.trim()) { toast('El nombre del tipo es obligatorio.', 'error'); return; }
    setGuardando(true);
    try {
      await guardarTipoVehiculo({ id: tipo?.id, nombre, icono, orden: Number(orden) || 0, activo });
      toast(tipo ? 'Tipo actualizado.' : 'Tipo creado.', 'success');
      onSaved();
    } catch (e) {
      toast(errMsg(e, 'No se pudo guardar el tipo.'), 'error');
    } finally { setGuardando(false); }
  }

  return (
    <div className="dlv-veh-form-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlv-veh-form" style={{ maxWidth: 440 }}>
        <div className="dlv-veh-head" style={{ padding: '.85rem 1rem' }}>
          <span className="dlv-veh-head-ico">{icono}</span>
          <div style={{ flex: 1 }}><strong>{tipo ? 'Editar tipo' : 'Nuevo tipo'}</strong><span>Tipos configurables</span></div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose}>✕</button>
        </div>
        <div className="dlv-veh-form-body">
          <div className="form-row"><label>Nombre</label><input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Moto-carga" /></div>
          <div className="form-row"><label>Icono</label>
            <div className="dlv-veh-iconos">
              {ICONOS_VEHICULO.map((x) => <button key={x.icono} type="button" className={icono === x.icono ? 'on' : ''} onClick={() => setIcono(x.icono)}>{x.icono}</button>)}
            </div>
          </div>
          <div className="dlv-veh-grid2">
            <div className="form-row"><label>Orden</label><input className="input" type="number" value={orden} onChange={(e) => setOrden(e.target.value)} /></div>
            <label className="dlv-veh-check" style={{ alignSelf: 'end', marginBottom: '.7rem' }}><input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} /> Activo</label>
          </div>
        </div>
        <div className="dlv-veh-form-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar tipo'}</button>
        </div>
      </div>
    </div>
  );
}

function GrupoForm({ grupo, onClose, onSaved }: { grupo: GrupoVehiculo | null; onClose: () => void; onSaved: () => void }) {
  const [nombre, setNombre] = useState(grupo?.nombre ?? '');
  const [color, setColor] = useState(grupo?.color ?? '#38bdf8');
  const [descripcion, setDescripcion] = useState(grupo?.descripcion ?? '');
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    if (!nombre.trim()) { toast('El nombre del grupo es obligatorio.', 'error'); return; }
    setGuardando(true);
    try {
      await guardarGrupoVehiculo({ id: grupo?.id, nombre, color, descripcion });
      toast(grupo ? 'Grupo actualizado.' : 'Grupo creado.', 'success');
      onSaved();
    } catch (e) {
      toast(errMsg(e, 'No se pudo guardar el grupo.'), 'error');
    } finally { setGuardando(false); }
  }

  return (
    <div className="dlv-veh-form-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlv-veh-form" style={{ maxWidth: 440 }}>
        <div className="dlv-veh-head" style={{ padding: '.85rem 1rem' }}>
          <span className="dlv-veh-head-ico" style={{ background: `${color}22`, borderColor: `${color}77` }}>🚩</span>
          <div style={{ flex: 1 }}><strong>{grupo ? 'Editar grupo' : 'Nuevo grupo'}</strong><span>Flotas organizativas opcionales</span></div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose}>✕</button>
        </div>
        <div className="dlv-veh-form-body">
          <div className="form-row"><label>Nombre</label><input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Flota Norte" /></div>
          <div className="form-row"><label>Color del grupo</label>
            <div className="dlv-veh-colores">
              {COLORES_VEHICULO.map((x) => <button key={x.color} type="button" className={color === x.color ? 'on' : ''} title={x.label} style={{ background: x.color }} onClick={() => setColor(x.color)} />)}
            </div>
          </div>
          <div className="form-row"><label>Descripción</label><textarea className="input" rows={2} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} /></div>
        </div>
        <div className="dlv-veh-form-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar grupo'}</button>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Kilometraje / combustible ───────────── */

export function RegistrosVehiculo({ vehiculo, pedidoId = null, onClose }: { vehiculo: VehiculoDelivery; pedidoId?: string | null; onClose: () => void }) {
  const [registros, setRegistros] = useState<Awaited<ReturnType<typeof listRegistrosVehiculo>>>([]);
  const [cargando, setCargando] = useState(true);
  const [odometro, setOdometro] = useState('');
  const [litros, setLitros] = useState('');
  const [monto, setMonto] = useState('');
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    listRegistrosVehiculo(vehiculo.id).then(setRegistros).catch(() => setRegistros([])).finally(() => setCargando(false));
  }, [vehiculo.id]);

  async function guardar() {
    if (!odometro && !litros && !monto) { toast('Registra al menos odómetro, litros o monto.', 'error'); return; }
    setGuardando(true);
    try {
      await registrarVehiculo({
        vehiculoId: vehiculo.id,
        pedidoId,
        odometro: odometro ? Number(odometro) : null,
        litros: litros ? Number(litros) : null,
        monto: monto ? Number(monto) : null,
        nota,
      });
      toast('Registro guardado.', 'success');
      setOdometro(''); setLitros(''); setMonto(''); setNota('');
      setRegistros(await listRegistrosVehiculo(vehiculo.id));
    } catch (e) {
      toast(errMsg(e, 'No se pudo guardar el registro.'), 'error');
    } finally { setGuardando(false); }
  }

  return (
    <div className="dlv-veh-form-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlv-veh-form" style={{ maxWidth: 560 }}>
        <div className="dlv-veh-head" style={{ padding: '.85rem 1rem' }}>
          <span className="dlv-veh-head-ico">{iconoVehiculo(vehiculo)}</span>
          <div style={{ flex: 1 }}><strong>Kilometraje y combustible</strong><span>{etiquetaVehiculo(vehiculo)} · registro propio de Delivery</span></div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose}>✕</button>
        </div>
        <div className="dlv-veh-form-body">
          <div className="dlv-veh-grid3">
            <div className="form-row"><label>Odómetro</label><input className="input" inputMode="decimal" value={odometro} onChange={(e) => setOdometro(e.target.value)} /></div>
            <div className="form-row"><label>Litros</label><input className="input" inputMode="decimal" value={litros} onChange={(e) => setLitros(e.target.value)} /></div>
            <div className="form-row"><label>Monto</label><input className="input" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} /></div>
          </div>
          <div className="form-row"><label>Nota</label><input className="input" value={nota} onChange={(e) => setNota(e.target.value)} /></div>
          <button type="button" className="btn btn-primary btn-sm" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Registrar'}</button>
          <div className="dlv-veh-regs">
            {cargando ? <CargaModulo tipo="tablero" etiqueta={"Cargando…"} /> : !registros.length ? <p className="muted">Sin registros todavía.</p> : registros.map((r) => (
              <div key={r.id} className="dlv-veh-reg">
                <span>{new Date(r.created_at).toLocaleString('es-VE')}</span>
                <b>{[r.odometro != null ? `${numeroTxt(r.odometro, 0)} km` : '', r.litros != null ? `${numeroTxt(r.litros)} L` : '', r.monto != null ? `${numeroTxt(r.monto)} ${r.moneda}` : ''].filter(Boolean).join(' · ')}</b>
                {r.nota && <span className="muted">{r.nota}</span>}
                {r.registrado_por_email && <span className="muted">por {r.registrado_por_email}</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
