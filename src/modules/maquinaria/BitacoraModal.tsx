import type { ReactNode } from 'react';
import { EquipoMovimientosModal } from './EquipoMovimientosModal';
import { ReporteDinamicoBitacoraModal } from './ReporteDinamicoBitacoraModal';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { VistaPrevia, Dato } from '@/shared/ui/VistaPrevia';
import { toast } from '@/shared/ui/Toast';
import { useRealtime } from '@/shared/lib/useRealtime';
import { date as fmtDate, dateTime, num as fmtNum, money } from '@/shared/lib/format';
import { listServiciosDeEquipo, type ServicioDeEquipo } from '@/modules/pedidos/servicios.repository';
import {
  listMantenimientos, addMantenimiento, updateMantenimiento, eliminarMantenimiento, resumenHorometro,
  TIPOS_MANTENIMIENTO, etiquetaTipoMant,
  type MantenimientoCalc,
} from './maquinariaMant.repository';
import { datosCombustibleDeEquipo, type DatosCombustibleEquipo } from './maquinariaEquipos.repository';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import { listRespuestasAlerta, TABLAS_ALERTAS_MANT, type RespuestaAlerta } from './alertasMantenimiento.repository';
import { lecturaVigenteEquipo, type LecturaVigente } from './flota.repository';
import { avisoDeEquipo, textoAviso, tonoAviso } from './avisoEquipo';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { useQuien } from '@/shared/lib/directorioUsuarios';
import { BitacoraSegmentada } from './BitacoraSegmentada';
import { MAX_FOTOS_MANTENIMIENTO, subirFotosMantenimiento } from './entregasAlmacen.repository';
import { tiposAlEditar } from './entregasAlmacen';
import { useEntregasDisponibles } from './EntregasAlmacenPanel';
import {
  esTipoRepuestosBitacora,
  normalizarRepuestosBitacora,
  resumenTextoRepuestosBitacora,
  totalRepuestosBitacora,
  UNIDADES_REPUESTO_BITACORA,
} from './bitacoraRepuestos';

interface RepuestoRowForm {
  descripcion: string;
  cantidad: string;
  unidad: string;
  precio_unitario: string;
  marca: string;
}

const REPUESTO_ROW_VACIO: RepuestoRowForm = {
  descripcion: '',
  cantidad: '1',
  unidad: 'UND',
  precio_unitario: '',
  marca: '',
};

export function BitacoraModal({ equipo, canWrite, actor, actorName, onClose, registroInicial = false, selectorServicio, onRegistrado }: {
  equipo: MaquinariaEquipo;
  canWrite: boolean;
  actor: string;
  actorName: string | null;
  onClose: () => void;
  registroInicial?: boolean;
  selectorServicio?: ReactNode;
  onRegistrado?: () => void;
}) {
  const [rows, setRows] = useState<MantenimientoCalc[]>([]);
  const [comb, setComb] = useState<DatosCombustibleEquipo | null>(null);
  const [servicios, setServicios] = useState<ServicioDeEquipo[]>([]);
  // Respuestas a las alertas de mantenimiento (sí/no se hará + mensaje), más reciente primero.
  const [respuestas, setRespuestas] = useState<RespuestaAlerta[]>([]);
  // Lectura vigente unificada (Combustible + Maquinaria + bitácora): la misma del catálogo.
  const [lectura, setLectura] = useState<LecturaVigente | null>(null);
  const [wspAbierto, setWspAbierto] = useState<string | null>(null);
  const quien = useQuien();
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(registroInicial);
  const [reporte, setReporte] = useState(false);
  const [reporteDinamico, setReporteDinamico] = useState(false);
  const [borrarId, setBorrarId] = useState<string | null>(null);
  // Edición: el mismo formulario precargado con el registro (se vuelve a montar con `formKey`).
  const [editando, setEditando] = useState<MantenimientoCalc | null>(null);
  const [formKey, setFormKey] = useState(0);
  // alta
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [tipo, setTipo] = useState<string>('cambio_aceite');
  const [pieza, setPieza] = useState('');
  const [horometro, setHorometro] = useState('');
  const [kilometraje, setKilometraje] = useState('');
  const [alertaKm, setAlertaKm] = useState('');
  const [aceite, setAceite] = useState('');
  const [refrigerante, setRefrigerante] = useState('');
  const [gasoil, setGasoil] = useState('');
  const [trabajo, setTrabajo] = useState('');
  const [consumibles, setConsumibles] = useState('');
  const [mecanico, setMecanico] = useState('');
  const [ubicacion, setUbicacion] = useState(equipo.ubicacion ?? '');
  const [refPago, setRefPago] = useState('');
  const [numeroFactura, setNumeroFactura] = useState('');
  const [monto, setMonto] = useState('');
  const [moneda, setMoneda] = useState('USD');
  const [solicitadoPor, setSolicitadoPor] = useState('');
  const [autorizadoPor, setAutorizadoPor] = useState('');
  const [manoObraCosto, setManoObraCosto] = useState('');
  const [manoObraDesc, setManoObraDesc] = useState('');
  const [repuestosRows, setRepuestosRows] = useState<RepuestoRowForm[]>([{ ...REPUESTO_ROW_VACIO }]);
  // 12-11-2026: fotos del mantenimiento (se ven en la vista previa del registro). Necesitan
  // la columna nueva de la migración de entregas del almacén: sin ella no se ofrecen.
  const [fotos, setFotos] = useState<File[]>([]);
  const conFotos = useEntregasDisponibles() === true;
  const [saving, setSaving] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [m, c, sv, ra, lv] = await Promise.all([
        listMantenimientos(equipo.id),
        datosCombustibleDeEquipo(equipo.combustible_equipo).catch(() => null),
        listServiciosDeEquipo(equipo.id).catch(() => [] as ServicioDeEquipo[]),
        listRespuestasAlerta(equipo.id).catch(() => [] as RespuestaAlerta[]),
        lecturaVigenteEquipo(equipo.id).catch(() => null),
      ]);
      setRows(m); setComb(c); setServicios(sv); setRespuestas(ra); setLectura(lv);
    } finally { setLoading(false); }
  }, [equipo.id, equipo.combustible_equipo]);
  useEffect(() => { void cargar(); }, [cargar]);
  useRealtime(['maquinaria_mantenimientos', 'maquinaria_lecturas', 'combustible_tanque_movimientos', 'ordenes', ...TABLAS_ALERTAS_MANT], () => { void cargar(); });

  const res = useMemo(() => resumenHorometro(rows), [rows]);
  // Mantenimiento preventivo: la MISMA regla del catálogo (avisoServicio con la lectura vigente
  // unificada y la base del último mantenimiento; 250 h si la ficha no trae frecuencia). Las
  // horas del último período de la bitácora se muestran solo como información.
  const av = useMemo(() => avisoDeEquipo(equipo, lectura), [equipo, lectura]);
  const freq = av.frecuenciaH;
  const alerta = !!av.aviso && av.aviso.nivel !== 'ok';
  // Horómetro vigente: el unificado; si aún no respondió, el de Combustible o el de la bitácora.
  const horometroVigente = lectura?.horometro ?? comb?.horometro ?? res.ultimoHorometro;

  const esRepuestos = esTipoRepuestosBitacora(tipo);
  const repuestosNormalizados = useMemo(
    () => normalizarRepuestosBitacora(repuestosRows.map((r) => ({
      descripcion: r.descripcion,
      cantidad: r.cantidad === '' ? 1 : Number(r.cantidad),
      unidad: r.unidad,
      precio_unitario: r.precio_unitario === '' ? null : Number(r.precio_unitario),
      marca: r.marca || null,
    }))),
    [repuestosRows],
  );
  const totalRepuestosCalc = useMemo(() => totalRepuestosBitacora(repuestosNormalizados), [repuestosNormalizados]);

  function actualizarRepuestoRow(idx: number, campo: keyof RepuestoRowForm, valor: string) {
    setRepuestosRows((prev) => {
      const next = prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row));
      if (campo === 'cantidad' || campo === 'precio_unitario') {
        const calc = totalRepuestosBitacora(normalizarRepuestosBitacora(next.map((r) => ({
          descripcion: r.descripcion || 'ITEM',
          cantidad: r.cantidad === '' ? 1 : Number(r.cantidad),
          unidad: r.unidad,
          precio_unitario: r.precio_unitario === '' ? null : Number(r.precio_unitario),
        }))));
        if (calc != null) setMonto(String(calc));
      }
      return next;
    });
  }

  function agregarRepuestoRow() {
    setRepuestosRows((prev) => [...prev, { ...REPUESTO_ROW_VACIO }]);
  }

  function quitarRepuestoRow(idx: number) {
    setRepuestosRows((prev) => {
      const next = prev.length <= 1 ? [{ ...REPUESTO_ROW_VACIO }] : prev.filter((_, i) => i !== idx);
      const calc = totalRepuestosBitacora(normalizarRepuestosBitacora(next.map((r) => ({
        descripcion: r.descripcion,
        cantidad: r.cantidad === '' ? 1 : Number(r.cantidad),
        unidad: r.unidad,
        precio_unitario: r.precio_unitario === '' ? null : Number(r.precio_unitario),
      }))));
      if (calc != null) setMonto(String(calc));
      return next;
    });
  }

  function limpiar() {
    setPieza(''); setHorometro(''); setKilometraje(''); setAlertaKm(''); setAceite(''); setRefrigerante(''); setGasoil(''); setTrabajo(''); setConsumibles(''); setMecanico('');
    setRefPago(''); setNumeroFactura(''); setMonto(''); setMoneda('USD'); setSolicitadoPor(''); setAutorizadoPor('');
    setManoObraCosto(''); setManoObraDesc('');
    setRepuestosRows([{ ...REPUESTO_ROW_VACIO }]);
    setFecha(new Date().toISOString().slice(0, 10)); setTipo('cambio_aceite'); setUbicacion(equipo.ubicacion ?? ''); setFotos([]);
  }

  function abrirEdicion(r: MantenimientoCalc) {
    const t = (v: number | null | undefined) => (v == null ? '' : String(v));
    setFecha(String(r.fecha).slice(0, 10)); setTipo(r.tipo ?? 'otro'); setPieza(r.pieza ?? '');
    setHorometro(t(r.horometro)); setKilometraje(t(r.kilometraje)); setAlertaKm(t(r.alerta_km));
    setAceite(t(r.aceite_lts)); setRefrigerante(t(r.refrigerante_lts)); setGasoil(t(r.gasoil_lts));
    setTrabajo(r.trabajo ?? ''); setConsumibles(r.consumibles ?? ''); setMecanico(r.mecanico ?? ''); setUbicacion(r.ubicacion ?? '');
    setRefPago(r.ref_pago ?? ''); setNumeroFactura(r.numero_factura ?? ''); setMonto(t(r.monto)); setMoneda(r.moneda || 'USD');
    setSolicitadoPor(r.solicitado_por ?? ''); setAutorizadoPor(r.autorizado_por ?? '');
    setManoObraCosto(t(r.costo_mano_obra)); setManoObraDesc(r.mano_obra_descripcion ?? '');
    if (r.repuestos_items?.length) {
      setRepuestosRows(r.repuestos_items.map((it) => ({
        descripcion: it.descripcion,
        cantidad: String(it.cantidad),
        unidad: it.unidad || 'UND',
        precio_unitario: it.precio_unitario != null ? String(it.precio_unitario) : '',
        marca: it.marca ?? '',
      })));
    } else if (esTipoRepuestosBitacora(r.tipo) && (r.pieza || r.consumibles)) {
      setRepuestosRows([{
        descripcion: (r.pieza || r.consumibles || '').trim(),
        cantidad: '1',
        unidad: 'UND',
        precio_unitario: r.monto != null ? String(r.monto) : '',
        marca: '',
      }]);
    } else {
      setRepuestosRows([{ ...REPUESTO_ROW_VACIO }]);
    }
    setEditando(r); setShowForm(true); setFormKey((k) => k + 1);
  }

  function cerrarForm() {
    setShowForm(false);
    if (editando) { setEditando(null); limpiar(); setFormKey((k) => k + 1); }
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const itemsRep = esRepuestos ? repuestosNormalizados : [];
    const resumenRep = itemsRep.length ? resumenTextoRepuestosBitacora(itemsRep) : '';
    const montoFinal = monto !== '' ? Number(monto) : (esRepuestos ? totalRepuestosCalc : null);
    setSaving(true);
    try {
      const datos = {
        equipo_id: equipo.id, fecha,
        tipo: tipo || null,
        pieza: tipo === 'cambio_pieza'
          ? (pieza || (itemsRep.length === 1 ? itemsRep[0].descripcion : resumenRep) || null)
          : null,
        horometro: horometro === '' ? null : Number(horometro),
        kilometraje: kilometraje === '' ? null : Number(kilometraje),
        alerta_km: alertaKm === '' ? null : Number(alertaKm),
        aceite_lts: aceite === '' ? null : Number(aceite),
        refrigerante_lts: refrigerante === '' ? null : Number(refrigerante),
        gasoil_lts: gasoil === '' ? null : Number(gasoil),
        trabajo: trabajo || (esRepuestos && itemsRep.length ? `Repuestos (${itemsRep.length} ítem${itemsRep.length > 1 ? 's' : ''})` : null),
        consumibles: consumibles || resumenRep || null,
        mecanico: mecanico || null, ubicacion: ubicacion || null,
        ref_pago: refPago || null,
        numero_factura: numeroFactura || null,
        monto: montoFinal,
        moneda: moneda || 'USD',
        solicitado_por: solicitadoPor || null,
        autorizado_por: autorizadoPor || null,
        costo_mano_obra: manoObraCosto === '' ? null : Number(manoObraCosto),
        mano_obra_descripcion: manoObraDesc || null,
        repuestos_items: itemsRep.length ? itemsRep : [],
      };
      // Las fotos se suben primero; la columna solo se manda si hay fotos nuevas.
      const subidas = fotos.length ? await subirFotosMantenimiento(equipo.id, fotos) : [];
      const extraFotos = subidas.length ? { fotos: [...(editando?.fotos ?? []), ...subidas] } : {};
      if (editando) {
        // Un registro con varios tipos (de una entrega del almacén) conserva los demás.
        const extraTipos = editando.tipos?.length ? { tipos: tiposAlEditar(editando.tipos, editando.tipo, tipo || 'otro') } : {};
        await updateMantenimiento(editando.id, { ...datos, ...extraFotos, ...extraTipos, observacion: editando.observacion });
        toast('Registro actualizado', 'success');
      } else {
        await addMantenimiento({ ...datos, ...extraFotos }, actor, actorName);
        toast('Mantenimiento registrado', 'success');
      }
      setEditando(null);
      limpiar();
      setFormKey((k) => k + 1);
      setShowForm(false);
      if (onRegistrado) { onRegistrado(); return; }
      await cargar();
    } catch (err) { toast(err instanceof Error ? err.message : 'No se pudo agregar', 'error'); }
    finally { setSaving(false); }
  }

  async function borrar(id: string) {
    try { await eliminarMantenimiento(id); await cargar(); toast('Eliminado', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
  }

  const footer = <button className="btn btn-primary" onClick={onClose}>Cerrar</button>;

  return (
    <Modal title={`🔧 ${registroInicial ? 'Registrar Servicio' : 'Bitácora'} · ${equipo.equipo}`} size="xl" onClose={onClose} footer={footer}>
      {!saving && selectorServicio}
      {!registroInicial && <div style={{ marginBottom: '.7rem', display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" onClick={() => setReporteDinamico(true)}>📊 Reporte dinámico</button>
        <button type="button" className="btn btn-ghost" onClick={() => setReporte(true)}>📋 Reporte de bitácora</button>
      </div>}
      {reporte && <EquipoMovimientosModal equipo={equipo} onClose={() => setReporte(false)} />}
      {reporteDinamico && <ReporteDinamicoBitacoraModal equipoInicial={equipo} onClose={() => setReporteDinamico(false)} />}
      {!registroInicial && <>
      {/* KPIs de horómetro */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.6rem', marginBottom: '.75rem' }}>
        <div className="card" style={{ margin: 0, padding: '.55rem .8rem' }}>
          <div className="muted" style={{ fontSize: '.68rem' }}>HORÓMETRO VIGENTE{lectura?.horometro_origen === 'combustible' || (lectura?.horometro == null && comb?.horometro != null) ? ' (⛽)' : ''}</div>
          <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700 }}>{horometroVigente != null ? fmtNum(horometroVigente) : '—'}</div>
        </div>
        <div className="card" style={{ margin: 0, padding: '.55rem .8rem' }}>
          <div className="muted" style={{ fontSize: '.68rem' }}>HRS. ÚLTIMO PERÍODO</div>
          <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700 }}>{res.horasUltimo != null ? fmtNum(res.horasUltimo) : '—'}</div>
        </div>
        <div className="card" style={{ margin: 0, padding: '.55rem .8rem' }}>
          <div className="muted" style={{ fontSize: '.68rem' }}>MANTENIMIENTO CADA{Number(equipo.mantenimiento_cada_hrs) > 0 ? '' : ' (empresa)'}</div>
          <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700 }}>{fmtNum(freq)} h{Number(equipo.mantenimiento_cada_km) > 0 ? ` · ${fmtNum(equipo.mantenimiento_cada_km)} km` : ''}</div>
        </div>
        <div className="card" style={{ margin: 0, padding: '.55rem .8rem' }}>
          <div className="muted" style={{ fontSize: '.68rem' }}>SERVICIO</div>
          <div style={{ marginTop: '.15rem' }}><span className={`badge ${tonoAviso(av.aviso)}`} style={{ fontWeight: 700 }}>{textoAviso(av.aviso)}</span></div>
        </div>
        <div className="card" style={{ margin: 0, padding: '.55rem .8rem' }}>
          <div className="muted" style={{ fontSize: '.68rem' }}>GASOIL CONSUMIDO (⛽)</div>
          <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700 }}>{comb ? `${fmtNum(comb.gasoilLts)} L` : '—'}</div>
        </div>
      </div>

      {alerta && av.aviso && (
        <div className="card" style={{ borderColor: av.aviso.nivel === 'vencido' ? 'var(--danger)' : 'var(--warning)', background: 'var(--bg-1)', marginBottom: '.75rem', padding: '.55rem .85rem' }}>
          {av.aviso.nivel === 'vencido' ? '⛔' : '⚠️'} <strong>Mantenimiento preventivo {av.aviso.nivel === 'vencido' ? 'vencido' : 'próximo'}:</strong>{' '}
          {av.aviso.nivel === 'vencido' ? `pasado por ${fmtNum(Math.abs(av.aviso.restante))} ${av.aviso.unidad}` : `faltan ${fmtNum(av.aviso.restante)} ${av.aviso.unidad}`}
          {' '}(lectura {fmtNum(av.aviso.unidad === 'h' ? lectura?.horometro ?? null : lectura?.kilometraje ?? null)} {av.aviso.unidad} · cada {fmtNum(av.aviso.unidad === 'h' ? freq : equipo.mantenimiento_cada_km)} {av.aviso.unidad}). Conviene programar servicio.
        </div>
      )}

      {/* Respuestas del encargado a las alertas de mantenimiento próximo / vencido (26/10/2026). */}
      {respuestas.length > 0 && (
        <div className="card" style={{ margin: '0 0 .75rem', padding: '.6rem .8rem', background: 'var(--bg-1)' }}>
          <div style={{ fontWeight: 700, fontSize: '.85rem', marginBottom: '.4rem' }}>🚨 Respuestas a alertas de mantenimiento <span className="badge" style={{ marginLeft: '.3rem' }}>{respuestas.length}</span></div>
          <div style={{ display: 'grid', gap: '.3rem' }}>
            {respuestas.map((r) => (
              <div key={r.id} style={{ borderTop: '1px dashed var(--border, #334)', paddingTop: '.3rem', fontSize: '.8rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                  <span className="muted" style={{ whiteSpace: 'nowrap' }}>{dateTime(r.created_at)}</span>
                  <span className="badge" style={{ background: r.nivel === 'vencido' ? 'var(--danger)' : 'var(--warning, #f59e0b)', color: r.nivel === 'vencido' ? '#fff' : '#1f1300', fontWeight: 700 }}>
                    {r.nivel === 'vencido' ? 'VENCIDO' : 'PRÓXIMO'}
                  </span>
                  <span style={{ color: r.decision === 'hara' ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>
                    {r.decision === 'hara' ? '✅ Sí hará' : '❌ No hará'}
                  </span>
                  <span style={{ flex: 1, minWidth: 140 }}>{r.mensaje}</span>
                  <span className="muted">{quien(r.actor_name, r.actor) || '—'}</span>
                  {r.lectura != null && r.frecuencia != null && (
                    <span className="muted mono" style={{ fontSize: '.72rem' }}>
                      {fmtNum(r.lectura)} {r.unidad} · cada {fmtNum(r.frecuencia)} {r.unidad}
                      {r.restante != null ? (r.restante <= 0 ? ` · pasado por ${fmtNum(Math.abs(r.restante))} ${r.unidad}` : ` · faltaban ${fmtNum(r.restante)} ${r.unidad}`) : ''}
                    </span>
                  )}
                  {r.texto_whatsapp && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setWspAbierto(wspAbierto === r.id ? null : r.id)}>
                      {wspAbierto === r.id ? '✕ Ocultar' : '📲 WhatsApp'}
                    </button>
                  )}
                </div>
                {wspAbierto === r.id && r.texto_whatsapp && (
                  <div style={{ marginTop: '.45rem' }}><CompartirWhatsapp texto={r.texto_whatsapp} /></div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Vínculo con Solicitudes de Servicio: mantenimientos pedidos/cotizados para este equipo. */}
      {servicios.length > 0 && (
        <div className="card" style={{ margin: '0 0 .75rem', padding: '.6rem .8rem', background: 'var(--bg-1)' }}>
          <div style={{ fontWeight: 700, fontSize: '.85rem', marginBottom: '.4rem' }}>🔧 Solicitudes de servicio de este equipo <span className="badge" style={{ marginLeft: '.3rem' }}>{servicios.length}</span></div>
          <div style={{ display: 'grid', gap: '.3rem' }}>
            {servicios.map((s) => (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap', fontSize: '.8rem', borderTop: '1px dashed var(--border, #334)', paddingTop: '.3rem' }}>
                <span className="mono"><strong>{s.oc_codigo ?? s.codigo}</strong></span>
                <span className="badge">{s.estado}</span>
                <span className="muted">{fmtDate(s.created_at)}</span>
                <span style={{ flex: 1, minWidth: 120 }}>{s.servicios.map((it) => `${it.nombre}${it.cantidad > 1 ? ` ×${it.cantidad}` : ''}`).join(' · ') || '—'}</span>
                {s.total != null && s.total > 0 && <span className="mono">{money(s.total)}</span>}
              </div>
            ))}
          </div>
          <p className="muted" style={{ fontSize: '.7rem', margin: '.4rem 0 0' }}>
            Vienen de <strong>Pedidos → Nuevo servicio</strong> (mantenimiento casado a este equipo). Aquí registras el seguimiento real (litros, filtros, trabajo…) en la bitácora.
          </p>
        </div>
      )}

      </>}

      {canWrite && !registroInicial && (
        <div style={{ marginBottom: '.6rem' }}>
          <button className="btn btn-sm btn-primary" onClick={() => (showForm ? cerrarForm() : setShowForm(true))}>{showForm ? '✕ Cancelar' : '+ Nuevo registro'}</button>
        </div>
      )}

      {showForm && canWrite && (
        <form key={formKey} onSubmit={handleAdd} className="card" style={{ padding: '.75rem', marginBottom: '.75rem' }}>
          {editando && <div className="aviso info sm" style={{ marginBottom: '.6rem' }}><span className="aviso-icono">✎</span><div>Editando el registro del <strong>{fmtDate(editando.fecha)}</strong> ({etiquetaTipoMant(editando.tipo)}). Los cambios quedan en la auditoría.</div></div>}
          <div className="form-grid">
            <div className="form-row">
              <label>Tipo de mantenimiento</label>
              <select className="input" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                {TIPOS_MANTENIMIENTO.map((t) => (
                  <option key={t.value} value={t.value}>{t.icon} {t.label}</option>
                ))}
              </select>
            </div>
            {tipo === 'cambio_pieza' ? (
              <div className="form-row">
                <label>Pieza cambiada</label>
                <input className="input" name="bit-pieza" placeholder="Ej.: MOTOR, BOMBA HIDRÁULICA, ALTERNADOR…"
                  defaultValue={pieza} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setPieza(e.target.value); }} />
              </div>
            ) : (
              <div className="form-row"><label>Fecha</label><input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
            )}
          </div>
          <div className="form-grid">
            {tipo === 'cambio_pieza' && (
              <div className="form-row"><label>Fecha</label><input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
            )}
            <div className="form-row"><label>Horómetro (lectura)</label><input className="input mono" name="bit-horometro" type="number" step="any" defaultValue={horometro} onChange={(e) => setHorometro(e.target.value)} /></div>
          </div>
          <div className="form-grid">
            <div className="form-row">
              <label>Kilometraje (lectura)</label>
              <input className="input mono" name="bit-km" type="number" step="any" defaultValue={kilometraje} onChange={(e) => setKilometraje(e.target.value)} placeholder="Odómetro km" />
            </div>
            <div className="form-row">
              <label>Indique alerta de kilometraje</label>
              <input className="input mono" name="bit-alerta-km" type="number" step="any" defaultValue={alertaKm} onChange={(e) => setAlertaKm(e.target.value)} placeholder="Avisar al llegar a… km" />
              <small className="muted">Al acercarse a este km, el equipo se avisa en Servicio de Mantenimiento.</small>
            </div>
          </div>
          <div className="form-grid">
            <div className="form-row"><label>Aceite (Lts)</label><input className="input mono" name="bit-aceite" type="number" step="any" defaultValue={aceite} onChange={(e) => setAceite(e.target.value)} /></div>
            <div className="form-row"><label>Refrigerante (Lts)</label><input className="input mono" name="bit-refrigerante" type="number" step="any" defaultValue={refrigerante} onChange={(e) => setRefrigerante(e.target.value)} /></div>
          </div>
          <div className="form-grid">
            <div className="form-row"><label>Gasoil (Lts)</label><input className="input mono" name="bit-gasoil" type="number" step="any" defaultValue={gasoil} onChange={(e) => setGasoil(e.target.value)} /></div>
            <div className="form-row"><label>Mecánico / taller</label><input className="input" name="bit-mecanico" defaultValue={mecanico} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setMecanico(e.target.value); }} /></div>
          </div>
          <div className="form-row"><label>Trabajo y/o servicio</label><input className="input" name="bit-trabajo" defaultValue={trabajo} onChange={(e) => setTrabajo(e.target.value)} /></div>
          <div className="form-grid">
            <div className="form-row"><label>Consumibles utilizados</label><input className="input" name="bit-consumibles" defaultValue={consumibles} onChange={(e) => setConsumibles(e.target.value)} /></div>
            <div className="form-row"><label>Ubicación</label><input className="input" name="bit-ubicacion" defaultValue={ubicacion} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setUbicacion(e.target.value); }} /></div>
          </div>
          {esRepuestos && (
            <div style={{ borderTop: '1px dashed var(--border)', margin: '.45rem 0', paddingTop: '.55rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem', marginBottom: '.4rem' }}>
                <span style={{ fontSize: '.78rem', fontWeight: 700 }}>
                  🔩 Repuestos de esta factura ({repuestosNormalizados.length})
                </span>
                <button type="button" className="btn btn-xs btn-primary" onClick={agregarRepuestoRow}>
                  + Agregar otro repuesto
                </button>
              </div>
              <p className="muted" style={{ fontSize: '.72rem', margin: '0 0 .45rem' }}>
                Agrega todos los repuestos incluidos en la misma factura con su cantidad y unidad (la cantidad puede variar en cada renglón).
              </p>
              <div style={{ display: 'grid', gap: '.4rem' }}>
                {repuestosRows.map((row, idx) => {
                  const cantN = row.cantidad === '' ? 1 : Number(row.cantidad);
                  const puN = row.precio_unitario === '' ? null : Number(row.precio_unitario);
                  const subN = puN != null && Number.isFinite(puN) && Number.isFinite(cantN) && cantN > 0
                    ? Math.round(cantN * puN * 100) / 100
                    : null;
                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(160px, 2.2fr) minmax(72px, .7fr) minmax(82px, .75fr) minmax(95px, 1fr) minmax(86px, .85fr) auto auto',
                        gap: '.35rem',
                        alignItems: 'center',
                      }}
                    >
                      <input
                        className="input"
                        placeholder={`Repuesto #${idx + 1} (ej. Filtro de aceite, Correa…)`}
                        value={row.descripcion}
                        onChange={(e) => actualizarRepuestoRow(idx, 'descripcion', e.target.value.toUpperCase())}
                      />
                      <input
                        className="input mono"
                        type="number"
                        step="any"
                        min="0.01"
                        title="Cantidad"
                        placeholder="Cant."
                        value={row.cantidad}
                        onChange={(e) => actualizarRepuestoRow(idx, 'cantidad', e.target.value)}
                      />
                      <select
                        className="input"
                        title="Unidad"
                        value={row.unidad}
                        onChange={(e) => actualizarRepuestoRow(idx, 'unidad', e.target.value)}
                      >
                        {UNIDADES_REPUESTO_BITACORA.map((u) => (
                          <option key={u} value={u}>{u}</option>
                        ))}
                      </select>
                      <input
                        className="input"
                        placeholder="Marca (opc.)"
                        value={row.marca}
                        onChange={(e) => actualizarRepuestoRow(idx, 'marca', e.target.value.toUpperCase())}
                      />
                      <input
                        className="input mono"
                        type="number"
                        step="0.01"
                        min="0"
                        title="Precio unitario (opcional)"
                        placeholder="P. Unit."
                        value={row.precio_unitario}
                        onChange={(e) => actualizarRepuestoRow(idx, 'precio_unitario', e.target.value)}
                      />
                      <span className="mono muted" style={{ fontSize: '.75rem', whiteSpace: 'nowrap', minWidth: 64, textAlign: 'right' }}>
                        {subN != null ? fmtNum(subN) : '—'}
                      </span>
                      <button
                        type="button"
                        className="btn btn-xs btn-ghost"
                        title="Quitar renglón"
                        style={{ color: 'var(--danger)' }}
                        onClick={() => quitarRepuestoRow(idx)}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
              {totalRepuestosCalc != null && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '.4rem', fontSize: '.8rem' }}>
                  <span className="muted" style={{ marginRight: '.4rem' }}>Total calculado de la factura:</span>
                  <strong className="mono" style={{ color: 'var(--success, #22c55e)' }}>
                    {moneda === 'Bs' ? 'Bs' : moneda === 'EUR' ? '€' : moneda === 'USDT' ? 'USDT' : '$'} {fmtNum(totalRepuestosCalc)}
                  </strong>
                </div>
              )}
            </div>
          )}
          <div style={{ borderTop: '1px dashed var(--border)', margin: '.45rem 0', paddingTop: '.45rem' }}>
            <div className="muted" style={{ fontSize: '.74rem', fontWeight: 700, marginBottom: '.35rem' }}>💳 Pago, factura y autorización (opcional)</div>
            <div className="form-grid">
              <div className="form-row">
                <label>N° de ref. de pago</label>
                <input className="input mono" name="bit-ref-pago" defaultValue={refPago} onChange={(e) => setRefPago(e.target.value)} placeholder="Ej. 36690608 · Ref. Bs / ID Binance" />
              </div>
              <div className="form-row">
                <label>N° de factura</label>
                <input className="input mono" name="bit-num-factura" defaultValue={numeroFactura} onChange={(e) => setNumeroFactura(e.target.value)} placeholder="Ej. 5751, 3374…" />
              </div>
            </div>
            <div className="form-grid">
              <div className="form-row">
                <label>Monto{esRepuestos ? ' total de la factura' : ''}</label>
                <div style={{ display: 'flex', gap: '.35rem' }}>
                  <input className="input mono" style={{ flex: 1 }} name="bit-monto" type="number" min={0} step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="0.00" />
                  <select className="input" style={{ width: 92 }} value={moneda} onChange={(e) => setMoneda(e.target.value)}>
                    <option value="USD">USD ($)</option>
                    <option value="Bs">Bs</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="USDT">USDT</option>
                  </select>
                </div>
              </div>
              <div className="form-row">
                <label>Quién hizo la solicitud</label>
                <input className="input" name="bit-solicitado-por" defaultValue={solicitadoPor} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setSolicitadoPor(e.target.value); }} placeholder="Nombre de quien solicitó el servicio" />
              </div>
            </div>
            <div className="form-grid">
              <div className="form-row">
                <label>👷 Mano de obra (costo)</label>
                <input
                  className="input mono"
                  name="bit-mano-obra"
                  type="number"
                  min={0}
                  step="0.01"
                  value={manoObraCosto}
                  onChange={(e) => setManoObraCosto(e.target.value)}
                  placeholder="0.00 (opcional)"
                />
              </div>
              <div className="form-row">
                <label>Detalle de mano de obra (opcional)</label>
                <input
                  className="input"
                  name="bit-mano-obra-desc"
                  value={manoObraDesc}
                  onChange={(e) => setManoObraDesc(e.target.value.toUpperCase())}
                  placeholder="Ej. Instalación, desmontaje, taller externo…"
                />
              </div>
            </div>
            <div className="form-row">
              <label>Quién autorizó</label>
              <input className="input" name="bit-autorizado-por" defaultValue={autorizadoPor} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setAutorizadoPor(e.target.value); }} placeholder="Nombre de quien autorizó el servicio" />
            </div>
          </div>
          {conFotos && (
            <div className="form-row">
              <label htmlFor="bit-fotos">Fotos del mantenimiento ({fotos.length}/{MAX_FOTOS_MANTENIMIENTO}) · opcional{editando?.fotos?.length ? ` · ya tiene ${editando.fotos.length}` : ''}</label>
              {fotos.length < MAX_FOTOS_MANTENIMIENTO && (
                <input id="bit-fotos" className="input" type="file" accept="image/*" multiple
                  onChange={(e) => {
                    const nuevas = Array.from(e.target.files ?? []).filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
                    setFotos((xs) => [...xs, ...nuevas].slice(0, MAX_FOTOS_MANTENIMIENTO));
                    e.target.value = '';
                  }} />
              )}
              {fotos.length > 0 && <small className="muted">{fotos.map((f) => f.name).join(' · ')} <button type="button" className="btn btn-xs btn-ghost" onClick={() => setFotos([])}>Quitar</button></small>}
            </div>
          )}
          <div style={{ textAlign: 'right' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Guardando…' : editando ? 'Guardar cambios' : 'Guardar registro'}</button>
          </div>
        </form>
      )}

      {/* 12-11-2026: bitácora por segmentos (Filtros, Aceite, Combustible, Mangueras, Cauchos…),
          cada uno con rango de fechas y buscador; al tocar un registro, su detalle con fotos. */}
      {!registroInicial && <BitacoraSegmentada rows={rows} equipo={equipo} canWrite={canWrite} loading={loading}
        onEditar={abrirEdicion} onBorrar={(id) => setBorrarId(id)} />}
      <p className="muted" style={{ fontSize: '.72rem', margin: '.4rem 0 0' }}>
        {equipo.combustible_equipo ? `Horómetro y gasoil ⛽ vinculados a Combustible (${equipo.combustible_equipo}).` : 'Equipo sin vincular a Combustible.'}
      </p>

      {borrarId && (
        <ConfirmDialog title="Eliminar registro" message="Se elimina este registro de la bitácora. Si tenía horómetro o km, el contador vigente se recalcula con las demás lecturas. No se puede deshacer." confirmText="Eliminar" danger
          preview={(() => { const r = rows.find((x) => x.id === borrarId); return r ? <VistaPrevia><Dato label="Equipo">{equipo.equipo}</Dato><Dato label="Fecha">{fmtDate(r.fecha)}</Dato><Dato label="Tipo">{etiquetaTipoMant(r.tipo)}</Dato><Dato label="Horómetro">{r.horometro != null ? fmtNum(r.horometro) : undefined}</Dato><Dato label="Trabajo">{r.trabajo ?? undefined}</Dato></VistaPrevia> : null; })()}
          onCancel={() => setBorrarId(null)} onConfirm={() => { const id = borrarId; setBorrarId(null); void borrar(id); }} />
      )}
    </Modal>
  );
}
