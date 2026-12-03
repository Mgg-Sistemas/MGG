import { CamposTelefonia, SelectorCategoriaAsignacion, useCategoriasAsignacion } from './catalogoCategoriasAsignacion';
/* ============================================================
   MGG · Asignaciones · Registrar o corregir una entrega

   Una entrega es de una persona, en una fecha, con VARIOS ítems: a un
   ingreso se le dan uniforme, botas, casco y laptop el mismo día, y
   cargarlos de a uno es cuatro veces el mismo trámite.

   Cada ítem se guarda como su propia asignación, porque cada uno se
   devuelve por separado: la laptop vuelve y el uniforme no.

   Al CORREGIR se edita un solo renglón —el que se tocó—, así que ahí no
   se agregan ni se quitan ítems.
   ============================================================ */
import { useEffect, useMemo, useState, type FormEvent, useRef } from 'react';
import { useRealtime } from '@/shared/lib/useRealtime';
import { useSession } from '@/modules/auth/authStore';
import { listVehiculos, type Vehiculo } from './vehiculos.repository';
import { normalizarPlaca, textoVehiculo } from './vehiculos';
import { VehiculosCatalogoModal } from './VehiculosCatalogoModal';
import { Modal } from '@/shared/ui/Modal';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { num } from '@/shared/lib/format';
import type { Asignacion, Existencia, Personal, Producto } from '@/shared/lib/types';
import { numeroFicha } from '@/modules/rrhh/fichaPersonal';
import {
  TIPOS_ASIGNACION, grupoDe, definicionTipo, errorRenglones, retornablePorDefecto,
} from './asignaciones';
import { MAX_FOTOS_ACTA, cedulaConPuntos, entregaPorDefecto, errorFotosActa, errorNumeroActa, modoNumeroActa, nombreCorto } from './actas';
import type { AsignacionInput, DatosActaEntrega } from './asignaciones.repository';

/** Quién entregó la última vez, para proponerlo la próxima (por navegador). */
const CLAVE_ULTIMA_ENTREGA = 'mgg.asignaciones.entrega';
function leerUltimaEntrega(): string | null { try { return localStorage.getItem(CLAVE_ULTIMA_ENTREGA); } catch { return null; } }
function guardarUltimaEntrega(id: string): void { try { localStorage.setItem(CLAVE_ULTIMA_ENTREGA, id); } catch { /* sin memoria, igual sirve */ } }

/** Hoy en formato yyyy-mm-dd, para que la fecha arranque puesta. */
function hoyIso(): string {
  const d = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Un ítem de la entrega, como lo maneja el formulario. */
interface Renglon {
  key: string;
  tipo: string;
  descripcion: string;
  delInventario: boolean;
  productoId: string;
  almacen: string;
  cantidad: string;
  serial: string;
  numeroLinea: string;
  serial_linea: string;
  operador: string;
  categoriaPersonalizada: string | null;
  retornable: boolean;
  /** Vehículo del catálogo (tipo vehiculo) y vigencia de la autorización. */
  vehiculoId: string;
  autorizacionHasta: string;
}

let contador = 0;
function renglonVacio(tipo = 'dotacion'): Renglon {
  contador += 1;
  return {
    key: `r${contador}`,
    tipo,
    descripcion: '',
    delInventario: false,
    productoId: '',
    almacen: '',
    cantidad: '1',
    serial: '',
    numeroLinea: '', serial_linea: '', operador: '', categoriaPersonalizada: null,
    retornable: retornablePorDefecto(tipo),
    vehiculoId: '',
    autorizacionHasta: '',
  };
}

function renglonDe(a: Asignacion): Renglon {
  contador += 1;
  return {
    key: `r${contador}`,
    tipo: a.tipo,
    descripcion: a.descripcion,
    delInventario: !!a.producto_id,
    productoId: a.producto_id ?? '',
    almacen: a.almacen ?? '',
    cantidad: String(a.cantidad ?? 1),
    serial: a.serial ?? '',
    numeroLinea: a.numero_linea ?? '', serial_linea: a.serial_linea ?? (a.tipo === 'linea_telefonica' ? a.serial ?? '' : ''), operador: a.operador ?? '', categoriaPersonalizada: a.categoria_personalizada ?? null,
    retornable: a.retornable,
    vehiculoId: a.vehiculo_id ?? '',
    autorizacionHasta: a.autorizacion_hasta ?? '',
  };
}

export function AsignacionFormModal({
  editando, personal, productos, existencias, guardando, actasNumeros = [], actasSinInstalar = false, onGuardar, onClose,
}: {
  editando: Asignacion | null;
  personal: Personal[];
  productos: Producto[];
  existencias: Existencia[];
  guardando: boolean;
  /** Los números de acta que ya existen: para mostrar cuál toca. */
  actasNumeros?: string[];
  /** La tabla de actas todavía no está en la base. */
  actasSinInstalar?: boolean;
  /** Al corregir, `acta` llega null: se edita un solo ítem y el acta no se toca. */
  onGuardar: (inputs: AsignacionInput[], acta: DatosActaEntrega | null) => void;
  onClose: () => void;
}) {
  const [personalId, setPersonalId] = useState(editando?.personal_id ?? '');
  const [fecha, setFecha] = useState(editando?.fecha_asignacion ?? hoyIso());
  // El acta de entrega (12-10-2026): quién entrega por la empresa, el número y las fotos del anexo.
  const [entregaId, setEntregaId] = useState(() => entregaPorDefecto(personal, leerUltimaEntrega()));
  const [numeroActa, setNumeroActa] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);
  const vistasFotos = useMemo(() => fotos.map((f) => ({ f, url: URL.createObjectURL(f) })), [fotos]);
  useEffect(() => () => { vistasFotos.forEach((v) => URL.revokeObjectURL(v.url)); }, [vistasFotos]);
  const anioEntrega = Number((fecha || hoyIso()).slice(0, 4)) || new Date().getFullYear();
  // Manual la primera vez, incremental después; si se borró un acta, el número libre vuelve a ser manual.
  const infoNumero = useMemo(() => modoNumeroActa(actasNumeros, anioEntrega), [actasNumeros, anioEntrega]);
  const numeroTocado = useRef(false);
  useEffect(() => {
    if (infoNumero.modo === 'libre' && !numeroTocado.current) setNumeroActa(infoNumero.sugerido);
    if (infoNumero.modo === 'auto' && !numeroTocado.current) setNumeroActa('');
  }, [infoNumero]);
  const entrega = personal.find((p) => p.id === entregaId) ?? null;
  const [historico, setHistorico] = useState(editando?.historico ?? false);
  const [observaciones, setObservaciones] = useState(editando?.observaciones ?? '');
  const [renglones, setRenglones] = useState<Renglon[]>(
    () => (editando ? [renglonDe(editando)] : [renglonVacio()]),
  );
  const [error, setError] = useState<string | null>(null);
  // Catálogo de vehículos (07-10-2026): asignar uno es autorizar a la persona a transitar en él.
  const { user } = useSession();
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [catalogoPara, setCatalogoPara] = useState<string | null>(null);
  const cargarVehiculos = () => { listVehiculos().then(setVehiculos).catch(() => undefined); };
  useEffect(() => { cargarVehiculos(); }, []);
  useRealtime(['vehiculos_catalogo'], cargarVehiculos);
  const opcionesVehiculo = useMemo(() => vehiculos.filter((v) => v.activo).map((v) => ({
    value: v.id, label: textoVehiculo(v), hint: v.placa, keywords: [v.marca ?? '', v.modelo ?? '', v.color ?? '', v.serial_carroceria ?? ''],
  })), [vehiculos]);
  function elegirVehiculo(key: string, id: string) {
    const v = vehiculos.find((x) => x.id === id);
    cambiar(key, { vehiculoId: id, descripcion: v ? textoVehiculo(v) : '', serial: v ? normalizarPlaca(v.placa) : '' });
  }

  const opcionesPersonal = useMemo(() => personal.map((p) => ({
    value: p.id,
    label: `${p.nombre} ${p.apellido ?? ''}`.trim(),
    hint: numeroFicha(p.numero_ficha),
    keywords: [p.cedula ?? '', p.cargo ?? '', p.departamento ?? ''],
  })), [personal]);
  // Quien suscribe el acta: nombre y apellido nada más (como firma la carta); se busca igual por el nombre completo.
  const opcionesSuscribe = useMemo(() => personal.map((p) => ({
    value: p.id,
    label: nombreCorto(p),
    hint: p.cargo ?? numeroFicha(p.numero_ficha),
    keywords: [`${p.nombre} ${p.apellido ?? ''}`, p.cedula ?? '', p.cargo ?? ''],
  })), [personal]);

  const opcionesProducto = useMemo(() => productos
    .filter((p) => (p.estado ?? 'activo') === 'activo')
    .map((p) => ({ value: p.id, label: p.nombre, hint: p.sku ?? '', keywords: [p.categoria ?? ''] })),
  [productos]);

  const almacenesDe = (productoId: string) => existencias
    .filter((e) => e.producto_id === productoId && Number(e.stock) > 0)
    .sort((a, b) => Number(b.stock) - Number(a.stock));

  function cambiar(key: string, patch: Partial<Renglon>) {
    setRenglones((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  /* Al cambiar de tipo se propone su default de retorno. Es una PROPUESTA: hay
     laptops que se regalan y uniformes que se devuelven, así que la casilla
     queda editable. */
  const categorias = useCategoriasAsignacion();

  /* Al elegir el producto se propone su nombre como descripción y el almacén
     con más stock: casi siempre es lo que se quería escribir. */
  function elegirProducto(key: string, id: string) {
    const p = productos.find((x) => x.id === id);
    const conStock = almacenesDe(id);
    setRenglones((rs) => rs.map((r) => (r.key === key
      ? {
        ...r,
        productoId: id,
        almacen: conStock[0]?.almacen ?? '',
        descripcion: r.descripcion.trim() || (p?.nombre ?? ''),
      }
      : r)));
  }

  /** El nuevo ítem hereda el tipo del anterior: se entrega por tandas del mismo palo. */
  function agregarItem() {
    setRenglones((rs) => {
      const anterior = rs[rs.length - 1];
      return [...rs, { ...renglonVacio(anterior?.tipo ?? 'dotacion'), categoriaPersonalizada: anterior?.categoriaPersonalizada ?? null }];
    });
  }

  function quitarItem(key: string) {
    setRenglones((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : rs));
  }

  /** Lo que el formulario tiene cargado, en la forma que espera el repositorio. */
  const aInputs = (): AsignacionInput[] => renglones.map((r) => ({
    personal_id: personalId,
    tipo: r.tipo,
    descripcion: r.descripcion,
    producto_id: r.delInventario ? (r.productoId || null) : null,
    almacen: r.delInventario ? (r.almacen || null) : null,
    cantidad: Number(r.cantidad),
    unidad: productos.find((p) => p.id === r.productoId)?.unidad ?? null,
    serial: r.serial,
    numero_linea: r.numeroLinea, serial_linea: r.serial_linea, operador: r.operador, categoria_personalizada: r.categoriaPersonalizada,
    fecha_asignacion: fecha,
    retornable: r.retornable,
    historico,
    observaciones,
    vehiculo_id: r.vehiculoId || null,
    autorizacion_hasta: r.autorizacionHasta || null,
  }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const inputs = aInputs();

    const mal = errorRenglones(inputs);
    if (mal) { setError(mal); return; }
    const sinVehiculo = renglones.find((r) => definicionTipo(r.tipo)?.pidePlaca && !r.vehiculoId);
    if (sinVehiculo) { setError('Elegí el vehículo del catálogo (o agregalo con 🚗 Catálogo).'); return; }

    if (!editando && !actasSinInstalar) {
      const n = numeroActa.trim();
      if (infoNumero.modo === 'primera' && !n) { setError(`Es la primera acta de ${anioEntrega} en el sistema: escribe su número (como 026-2026) para seguir el correlativo que traía el Drive.`); return; }
      const malNumero = errorNumeroActa(n);
      if (malNumero) { setError(malNumero); return; }
      if (infoNumero.modo !== 'auto' && n && actasNumeros.includes(n)) { setError(`Ya existe el acta ${n}. ${infoNumero.libres.length ? `Libres: ${infoNumero.libres.join(', ')}.` : ''}`.trim()); return; }
      const malFotos = errorFotosActa(fotos);
      if (malFotos) { setError(malFotos); return; }
    }

    for (let i = 0; i < renglones.length; i += 1) {
      const r = renglones[i];
      if (!r.delInventario) continue;
      if (!r.productoId) { setError(`Ítem ${i + 1}: elegí el producto del inventario.`); return; }
      if (!r.almacen) { setError(`Ítem ${i + 1}: elegí de qué almacén sale.`); return; }
      // El stock solo se exige cuando el movimiento va a ocurrir de verdad: una
      // carga histórica no descuenta nada, y pedirle existencia trabaría el
      // registro de algo que ya pasó.
      if (historico || editando) continue;
      const hay = Number(almacenesDe(r.productoId).find((e) => e.almacen === r.almacen)?.stock ?? 0);
      if (Number(r.cantidad) > hay) {
        setError(`Ítem ${i + 1}: en ${r.almacen} hay ${num(hay)} y estás entregando ${num(Number(r.cantidad))}.`);
        return;
      }
    }

    if (editando) { onGuardar(inputs, null); return; }
    if (entregaId) guardarUltimaEntrega(entregaId);
    // En automático se manda vacío: la base pone el siguiente con candado (dos personas a la vez no lo repiten).
    onGuardar(inputs, { entrega, numero: infoNumero.modo === 'auto' ? '' : numeroActa.trim(), fotos });
  }

  function agregarFotos(lista: FileList | null) {
    const nuevas = Array.from(lista ?? []);
    if (!nuevas.length) return;
    const mal = errorFotosActa(nuevas, fotos.length);
    if (mal) { setError(mal); return; }
    setError(null);
    setFotos((fs) => [...fs, ...nuevas].slice(0, MAX_FOTOS_ACTA));
  }

  const titulo = editando
    ? '✎ Corregir asignación'
    : renglones.length > 1 ? `🎒 Nueva entrega · ${renglones.length} ítems` : '🎒 Nueva asignación';

  return (
    <Modal
      title={titulo}
      size="xl"
      onClose={() => !guardando && onClose()}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={guardando}>Cancelar</button>
          <button type="submit" form="form-asignacion" className="btn btn-primary" disabled={guardando}>
            {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : `Registrar ${renglones.length > 1 ? `${renglones.length} ítems` : ''}`.trim()}
          </button>
        </>
      }
    >
      <form id="form-asignacion" onSubmit={submit}>
        {/* ── Lo que vale para toda la entrega ── */}
        <div className="form-row">
          <label>Trabajador *</label>
          <SearchSelect
            options={opcionesPersonal}
            value={personalId}
            onChange={setPersonalId}
            placeholder="🔍 Buscar por nombre, ficha o cédula…"
            sinPreseleccion
          />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.6rem', alignItems: 'flex-start' }}>
          <div className="form-row" style={{ flex: '0 1 200px' }}>
            <label>Fecha de la entrega *</label>
            <input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </div>
          {!editando && (
            <>
              <div className="form-row" style={{ flex: '2 1 260px' }}>
                <label>Quien suscribe</label>
                <SearchSelect
                  options={opcionesSuscribe}
                  value={entregaId}
                  onChange={setEntregaId}
                  placeholder="🔍 Quien suscribe el acta (Gerente General…)"
                  sinPreseleccion
                />
                <small className="hint muted" style={{ fontSize: '.74rem' }}>
                  {entrega ? `Va en el acta como ${entrega.nombre} ${entrega.apellido ?? ''}${entrega.cedula ? `, C.I. ${cedulaConPuntos(entrega.cedula)}` : ''}${entrega.cargo ? `, ${entrega.cargo}` : ''}.` : 'Quien suscribe el acta: su nombre, cédula y cargo salen de su ficha de RRHH.'}
                </small>
              </div>
              <div className="form-row" style={{ flex: '0 1 170px' }}>
                <label>N° de acta</label>
                <input className="input mono" value={infoNumero.modo === 'auto' ? infoNumero.sugerido : numeroActa}
                  onChange={(e) => { numeroTocado.current = true; setNumeroActa(e.target.value); }}
                  placeholder={actasSinInstalar ? '—' : infoNumero.modo === 'primera' ? '026-2026' : infoNumero.sugerido}
                  readOnly={infoNumero.modo === 'auto'} disabled={actasSinInstalar} required={!actasSinInstalar && infoNumero.modo === 'primera'}
                  title={infoNumero.modo === 'auto' ? 'Correlativo automático: sigue al último acta del año' : undefined}
                  style={infoNumero.modo === 'auto' ? { background: 'var(--surface-2)', cursor: 'default' } : undefined} />
                <small className="hint muted" style={{ fontSize: '.74rem' }}>
                  {actasSinInstalar ? 'Falta instalar las actas en la base.'
                    : infoNumero.modo === 'primera' ? `Primera acta de ${anioEntrega} en el sistema: escríbela a mano para seguir el correlativo del Drive. Después sale sola.`
                    : infoNumero.modo === 'libre' ? `Se borró un acta y quedó libre el ${infoNumero.libres.join(', ')}: se propone; puedes escribir otro.`
                    : 'Correlativo automático · sigue al último acta del año.'}
                </small>
              </div>
            </>
          )}
        </div>

        {/* ── Los ítems ── */}
        {renglones.map((r, i) => {
          const def = definicionTipo(r.tipo);
          const almacenes = almacenesDe(r.productoId);
          return (
            <div key={r.key} className="card" style={{ padding: '.7rem', marginTop: '.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.4rem' }}>
                <strong style={{ fontSize: '.82rem' }}>Ítem {i + 1}</strong>
                {!editando && renglones.length > 1 && (
                  <button type="button" className="btn btn-icon btn-ghost" title="Quitar este ítem"
                    style={{ marginLeft: 'auto' }} onClick={() => quitarItem(r.key)}>🗑</button>
                )}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.6rem' }}>
                <div className="form-row" style={{ flex: '0 1 220px' }}>
                  <label>Categoría *</label>
                  {/* Agrupado en las tres clases: bienes y equipo, dotación, vehículos. */}
                  <SelectorCategoriaAsignacion base={r.tipo} nombre={r.categoriaPersonalizada}
                    alcance={grupoDe(r.tipo)} catalogo={categorias.catalogo} crear={categorias.guardar}
                    opciones={TIPOS_ASIGNACION.map((t) => ({ value: t.key, label: t.label }))}
                    onChange={(base, nombre, alcance) => {
                      const tipo = nombre ? alcance === 'dotacion' ? 'dotacion' : alcance === 'vehiculos' ? 'vehiculo' : 'otro' : base;
                      cambiar(r.key, { tipo, categoriaPersonalizada: nombre, retornable: retornablePorDefecto(tipo) });
                    }} />
                </div>
                <div className="form-row" style={{ flex: '2 1 280px' }}>
                  <label>¿Qué se asigna? *</label>
                  <input className="input"
                    value={r.descripcion}
                    onChange={(e) => cambiar(r.key, { descripcion: e.target.value })}
                    placeholder={def?.pidePlaca ? 'Toyota Hilux 2019 blanca, moto Bera 150…' : 'Laptop Lenovo T480, uniforme completo talla M…'} />
                </div>
              </div>

              {(def?.pideSerial || def?.pideLinea || def?.pidePlaca) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.6rem' }}>
                  {def?.pidePlaca && (
                    <>
                      <div className="form-row" style={{ flex: '2 1 280px' }}>
                        <label>Vehículo del catálogo *</label>
                        <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
                          <div style={{ flex: 1 }}>
                            <SearchSelect options={opcionesVehiculo} value={r.vehiculoId} onChange={(id) => elegirVehiculo(r.key, id)}
                              placeholder={vehiculos.length ? '🔍 Placa, marca, modelo…' : 'Todavía no hay vehículos: agregá uno'} sinPreseleccion />
                          </div>
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCatalogoPara(r.key)} title="Agregar, editar o borrar vehículos">🚗 Catálogo</button>
                        </div>
                        <small className="hint muted" style={{ fontSize: '.74rem' }}>Asignar el vehículo es autorizar a la persona a transitar en él. Al guardar se imprime la 🪪 autorización.</small>
                      </div>
                      <div className="form-row" style={{ flex: '1 1 160px' }}>
                        <label>Autorización vigente hasta</label>
                        <input className="input" type="date" value={r.autorizacionHasta} onChange={(e) => cambiar(r.key, { autorizacionHasta: e.target.value })} />
                        <small className="hint muted" style={{ fontSize: '.74rem' }}>Vacío = hasta que devuelva el vehículo.</small>
                      </div>
                    </>
                  )}
                  {def?.pideSerial && (
                    <div className="form-row" style={{ flex: '1 1 200px' }}>
                      <label>Serial</label>
                      <input className="input mono" value={r.serial} onChange={(e) => cambiar(r.key, { serial: e.target.value })} placeholder="S/N del equipo" />
                    </div>
                  )}
                  {(def?.pideLinea || r.tipo === 'equipo_electronico') && (
                    <CamposTelefonia linea={r.numeroLinea} serial={r.serial_linea} operadora={r.operador}
                      requerida={!!def?.pideLinea} onChange={(campo, valor) => cambiar(r.key, campo === 'numero_linea'
                        ? { numeroLinea: valor } : { [campo]: valor })} />
                  )}
                </div>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: '.45rem', cursor: 'pointer', fontSize: '.85rem', marginTop: '.3rem' }}>
                <input type="checkbox" checked={r.delInventario}
                  onChange={(e) => cambiar(r.key, e.target.checked
                    ? { delInventario: true }
                    : { delInventario: false, productoId: '', almacen: '' })} />
                <span>📦 <strong>Sale del inventario</strong>
                  <span className="hint muted" style={{ fontSize: '.75rem' }}> · se descuenta del almacén y queda en el kardex. Destildá si no está fichado, como una línea telefónica.</span>
                </span>
              </label>

              {r.delInventario && (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.6rem', marginTop: '.4rem' }}>
                    <div className="form-row" style={{ flex: '2 1 240px' }}>
                      <label>Producto *</label>
                      <SearchSelect
                        options={opcionesProducto}
                        value={r.productoId}
                        onChange={(id) => elegirProducto(r.key, id)}
                        placeholder="🔍 Buscar producto…"
                        sinPreseleccion
                      />
                    </div>
                    <div className="form-row" style={{ flex: '1 1 190px' }}>
                      <label>Almacén *</label>
                      <select className="select" value={r.almacen} onChange={(e) => cambiar(r.key, { almacen: e.target.value })} disabled={!r.productoId}>
                        <option value="">— elegí —</option>
                        {almacenes.map((e) => (
                          <option key={e.almacen} value={e.almacen}>{e.almacen} · {num(Number(e.stock))}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-row" style={{ flex: '0 1 110px' }}>
                      <label>Cantidad *</label>
                      <input className="input mono" type="number" min="0" step="any" value={r.cantidad}
                        onChange={(e) => cambiar(r.key, { cantidad: e.target.value })} />
                    </div>
                  </div>
                  {r.productoId && !almacenes.length && (
                    <small className="muted" style={{ color: 'var(--warning)' }}>
                      Ese producto no tiene stock en ningún almacén. Si es una carga histórica, marcá el modo histórico abajo.
                    </small>
                  )}
                </>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: '.45rem', cursor: 'pointer', fontSize: '.85rem', marginTop: '.35rem' }}>
                <input type="checkbox" checked={r.retornable} onChange={(e) => cambiar(r.key, { retornable: e.target.checked })} />
                <span>↩ <strong>Tiene que devolverlo</strong>
                  <span className="hint muted" style={{ fontSize: '.75rem' }}> · queda pendiente hasta que lo entregue. La dotación, el material de oficina y los implementos de seguridad no vuelven.</span>
                </span>
              </label>
            </div>
          );
        })}

        {!editando && (
          <button type="button" className="btn btn-ghost" style={{ marginTop: '.5rem' }} onClick={agregarItem}>
            + Agregar ítem
          </button>
        )}

        {/* ── Lo que vale para toda la entrega, otra vez ── */}
        <div className="card" style={{ padding: '.7rem', marginTop: '.6rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '.45rem', cursor: 'pointer', fontSize: '.88rem' }}
            title="Ese material salió del almacén hace rato: descontarlo hoy lo contaría dos veces">
            <input type="checkbox" checked={historico} onChange={(e) => setHistorico(e.target.checked)} />
            <span>📜 <strong>Modo histórico</strong> (ya existía antes del sistema)
              <span className="hint muted" style={{ fontSize: '.76rem' }}> · se registra para el historial y <strong>NO toca el inventario</strong>, porque ese material ya había salido del almacén. Tampoco se exige stock. Aplica a <strong>todos los ítems</strong> de esta entrega.</span>
            </span>
          </label>
        </div>

        <div className="form-row" style={{ marginTop: '.6rem' }}>
          <label>Observación</label>
          <textarea className="textarea" rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Para qué se entrega, estado de los equipos, accesorios incluidos… (va en el acta)" />
        </div>

        {!editando && !actasSinInstalar && (
          <div className="card" style={{ padding: '.7rem', marginTop: '.6rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '.85rem' }}>📷 Anexo fotográfico</strong>
              <span className="hint muted" style={{ fontSize: '.76rem' }}>· la foto de lo entregado, hasta {MAX_FOTOS_ACTA}; va en la segunda hoja del acta. Se pueden agregar después.</span>
              {fotos.length < MAX_FOTOS_ACTA && (
                <label className="btn btn-sm btn-ghost" style={{ marginLeft: 'auto', cursor: 'pointer' }}>
                  + Fotos
                  <input type="file" accept="image/*" multiple hidden onChange={(e) => { agregarFotos(e.target.files); e.target.value = ''; }} />
                </label>
              )}
            </div>
            {!!vistasFotos.length && (
              <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginTop: '.5rem' }}>
                {vistasFotos.map((v, i) => (
                  <div key={v.url} style={{ width: 120, fontSize: '.7rem' }}>
                    <img src={v.url} alt={v.f.name} style={{ width: '100%', height: 80, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--border)' }} />
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.25rem' }}>
                      <span className="muted" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={v.f.name}>{v.f.name}</span>
                      <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .3rem', color: 'var(--danger)' }} title="Quitar" onClick={() => setFotos((fs) => fs.filter((_, j) => j !== i))}>🗑</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {error && <p style={{ color: 'var(--danger)', margin: '.5rem 0 0', fontSize: '.85rem' }}>{error}</p>}
      </form>
      {catalogoPara && (
        <VehiculosCatalogoModal vehiculos={vehiculos} canWrite actor={user?.email ?? 'sistema'}
          onClose={() => setCatalogoPara(null)} onChanged={cargarVehiculos}
          onElegir={(v) => { elegirVehiculo(catalogoPara, v.id); setCatalogoPara(null); }} />
      )}
    </Modal>
  );
}
