/* ============================================================
   MGG · Alimentación · Comidas (vista de teléfono)

   La pantalla del cocinero con el celular: elige su cocina, toca
   🍳 Desayuno, 🍛 Almuerzo o 🌙 Cena, pone cuántas personas comieron
   y qué se gastó, le saca hasta 4 fotos y guarda. Puede cargar un día
   anterior. Después lo manda por WhatsApp, como el surtidor de
   combustible.

   Escribe en las MISMAS tablas que el módulo de PC (crearComida /
   editarComida / eliminarComida, que descuentan y devuelven el
   inventario), así que lo que se carga acá lo ve la analista al
   instante en la PC (realtime), donde lo verifica y lo corrige.
   ============================================================ */
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useRealtime } from '@/shared/lib/useRealtime';
import { recargarCategoriasCocina } from './categoriasCocina';
import { esSeleccionable, excesosDeConsumo, mensajeExcesos, type ViverParaConsumo } from './stockConsumo';
import { toast } from '@/shared/ui/Toast';
import { Modal } from '@/shared/ui/Modal';
import { EmptyState } from '@/shared/ui/EmptyState';
import { num, dateTime } from '@/shared/lib/format';
import type { CocinaComida, TipoComida, Cocina, Producto } from '@/shared/lib/types';
import {
  crearComida, editarComida, eliminarComida, labelTipoComida, listComidas, listCocinasQueSirven,
  listViveresGlobal, esResguardo, type ViverDisponible,
} from './cocina.repository';
import { firmarPortadasRecetas, listRecetasCocina, type CocinaReceta } from './cocinaRecetas.repository';
import { RecetasCatalogoModal } from './RecetasCatalogoModal';
import { StockMovilModal } from './StockMovilModal';
import { EMOJI_COMIDA, enlaceWhatsapp, fechaComidaTexto, mensajeComida } from './mensajeComida';
import { compartirMovimiento, puedeCompartir } from '@/modules/combustible/mensajeMovimiento';
import { FotosDelMovimiento, SelectorFotos } from '@/modules/combustible/FotosMovimiento';
import { MODULO_ADJUNTO_COMIDA, contarFotos, subirFotos } from '@/modules/combustible/adjuntosCombustible.repository';
import { RUTA_COCINA_TELEFONO } from '@/modules/usuarios/permisos.repository';
import { AtajosTelefono } from '@/shared/ui/AtajosTelefono';
import { NombreUsuario } from '@/shared/ui/NombreUsuario';

/** Cuántas comidas se ven por página en el teléfono. El libro completo está en la PC. */
export const ULTIMAS_COMIDAS_TELEFONO = 10;
const HISTORIAL_TELEFONO = 60;

const TIPOS: TipoComida[] = ['desayuno', 'almuerzo', 'cena'];
const CLAVE_COCINA = 'mgg.cocinaMovil.cocinaId';

const hoyVE = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
/** Día de planta de una comida guardada (AAAA-MM-DD). */
const diaVE = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

const leerCocina = () => { try { return localStorage.getItem(CLAVE_COCINA) ?? ''; } catch { return ''; } };
const guardarCocina = (id: string) => { try { localStorage.setItem(CLAVE_COCINA, id); } catch { /* sin almacenamiento: se vuelve a elegir */ } };

export function CocinaMovilView() {
  const { user } = useSession();
  const { can, appUser, soloTelefono } = usePermissions();
  const canWrite = can('cocina', 'escritura');
  // El cocinero no tiene módulo de escritorio al que volver.
  const esCocinero = soloTelefono;
  const actor = user?.email ?? 'sistema';
  const actorName = appUser?.nombre?.trim() || user?.email || null;

  const [cocinas, setCocinas] = useState<{ cocina: Cocina; almacenNombre: string | null }[]>([]);
  const [selId, setSelId] = useState(leerCocina);
  const [comidas, setComidas] = useState<CocinaComida[]>([]);
  const [fotos, setFotos] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const [cocinaLeida, setCocinaLeida] = useState<string | null>(null);
  const [errorComidas, setErrorComidas] = useState<string | null>(null);
  const turnoComidas = useRef(0);
  const [form, setForm] = useState<{ tipo: TipoComida; comida: CocinaComida | null } | null>(null);
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [viveresSel, setViveresSel] = useState<Producto[]>([]);
  const [recetas, setRecetas] = useState<CocinaReceta[]>([]);
  const [portadas, setPortadas] = useState<Record<string, string>>({});
  const [modalRecetas, setModalRecetas] = useState(false);
  const [modalStock, setModalStock] = useState(false);
  const [eligiendoCentro, setEligiendoCentro] = useState(false);
  const [paginaHist, setPaginaHist] = useState(1);
  const swipeX = useRef<number | null>(null);

  const reloadRecetas = useCallback(async () => {
    try {
      const rs = await listRecetasCocina();
      setRecetas(rs);
      setPortadas(await firmarPortadasRecetas(rs));
    } catch {
      /* si aún no existe la tabla cocina_recetas, no bloquea el módulo */
    }
  }, []);

  const reloadCocinas = useCallback(async () => {
    const cs = await listCocinasQueSirven();
    setCocinas(cs);
    setSelId((prev) => (prev && cs.some((c) => c.cocina.id === prev) ? prev : cs[0]?.cocina.id ?? ''));
  }, []);

  const reloadComidas = useCallback(async (id: string) => {
    const turno = ++turnoComidas.current;
    if (!id) { setComidas([]); setFotos(new Map()); setCocinaLeida(null); return; }
    try {
      const ultimas = await listComidas({ cocinaId: id, limite: HISTORIAL_TELEFONO });
      if (turno !== turnoComidas.current) return;
      setComidas(ultimas);
      setPaginaHist(1);
      setFotos(new Map());
      setErrorComidas(null);
      setCocinaLeida(id);
      const adjuntas = await contarFotos(ultimas.map((c) => c.id), MODULO_ADJUNTO_COMIDA).catch(() => null);
      if (adjuntas && turno === turnoComidas.current) setFotos(adjuntas);
    } catch {
      if (turno === turnoComidas.current) setErrorComidas(id);
    }
  }, []);

  useEffect(() => {
    let cancel = false;
    reloadCocinas().catch((e) => { if (!cancel) toast(e instanceof Error ? e.message : 'No se pudo cargar', 'error'); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [reloadCocinas]);
  useEffect(() => { if (selId) guardarCocina(selId); void reloadComidas(selId).catch(() => {}); }, [selId, reloadComidas]);
  useRealtime(['cocinas', 'cocina_comidas', 'combustible_adjuntos'], () => {
    void reloadCocinas().catch(() => {});
    void reloadComidas(selId).catch(() => {});
  });

  const sel = useMemo(() => cocinas.find((c) => c.cocina.id === selId) ?? null, [cocinas, selId]);
  const esResguardoSel = esResguardo(sel?.cocina);
  const cargandoComidas = cocinaLeida !== selId && errorComidas !== selId;
  const detalle = !cargandoComidas && errorComidas !== selId && detalleId ? comidas.find((c) => c.id === detalleId) ?? null : null;

  const reloadViveresSel = useCallback(async (almacenNombre: string | null) => {
    try {
      const vs = await listViveresGlobal(almacenNombre);
      setViveresSel(vs.map((v) => ({ ...v.producto, stock: v.stock })));
    } catch {
      setViveresSel([]);
    }
  }, []);

  useEffect(() => { void reloadRecetas(); }, [reloadRecetas]);
  useEffect(() => { void reloadViveresSel(sel?.almacenNombre ?? null); }, [sel?.almacenNombre, reloadViveresSel]);
  useRealtime(['cocina_recetas'], () => { void reloadRecetas(); });

  const totalPaginas = Math.max(1, Math.ceil(comidas.length / ULTIMAS_COMIDAS_TELEFONO));
  const paginaActual = Math.min(paginaHist, totalPaginas);
  const comidasPagina = useMemo(() => {
    const start = (paginaActual - 1) * ULTIMAS_COMIDAS_TELEFONO;
    return comidas.slice(start, start + ULTIMAS_COMIDAS_TELEFONO);
  }, [comidas, paginaActual]);

  const hoy = hoyVE();
  const hoyComidas = useMemo(() => comidas.filter((c) => diaVE(c.at) === hoy), [comidas, hoy]);

  return (
    <div className="surtidor comidas-movil">
      <header className="surt-head">
        <div>
          <h1>{esResguardoSel ? '🏬 Resguardo' : '🍳 Comidas'}</h1>
          <div className="muted" style={{ fontSize: '.85rem' }}><NombreUsuario nombre={actorName} correo={actor} /></div>
        </div>
        {!esCocinero && <Link to="/app/cocina?completo=1" className="btn btn-ghost">🖥 Módulo completo</Link>}
      </header>
      <AtajosTelefono actual={RUTA_COCINA_TELEFONO} />

      {loading && <CargaModulo tipo="telefono" etiqueta={"Cargando…"} />}
      {!loading && !cocinas.length && <EmptyState icon="🍳" message="No hay cocinas ni resguardos activos. Se crean desde Control de Alimentación en la PC." />}

      {cocinas.length > 1 && (eligiendoCentro || !sel) && (
        <>
          <div className="surt-rotulo">1. Selecciona la cocina</div>
          <div className="comida-centros-grid" role="tablist" aria-label="Cocina o Resguardo">
            {cocinas.map(({ cocina, almacenNombre }) => {
              const resg = esResguardo(cocina);
              return (
                <button
                  key={cocina.id}
                  type="button"
                  role="tab"
                  aria-selected={cocina.id === selId}
                  className={`comida-centro-card${cocina.id === selId ? ' sel' : ''}`}
                  onClick={() => { setSelId(cocina.id); setEligiendoCentro(false); setForm(null); }}
                >
                  <div className="nombre">{resg ? `🏬 ${cocina.nombre}` : `🍳 ${cocina.nombre}`}</div>
                  <div className="sub">{almacenNombre ?? 'sin almacén'}{resg ? ' · Resguardo' : ''}</div>
                </button>
              );
            })}
          </div>
          <p className="muted" style={{ textAlign: 'center', fontSize: '.82rem', margin: '.3rem 0 1rem' }}>
            Toca una cocina para ver sus acciones e historial.
          </p>
        </>
      )}

      {sel && cocinas.length > 1 && !eligiendoCentro && (
        <div className="comida-centro-activo">
          <div className="comida-centro-activo-info">
            <div className="comida-centro-activo-nombre">
              {esResguardoSel ? `🏬 ${sel.cocina.nombre}` : `🍳 ${sel.cocina.nombre}`}
            </div>
            <div className="comida-centro-activo-sub">
              {sel.almacenNombre ?? 'Sin almacén vinculado'}{esResguardoSel ? ' · Resguardo' : ''}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => { setForm(null); setEligiendoCentro(true); }}
          >
            ⇄ Cambiar
          </button>
        </div>
      )}

      {sel && !eligiendoCentro && !form && canWrite && (
        esResguardoSel ? (
          <div className="surt-acciones resguardo">
            <button type="button" className="surt-btn-resguardo" onClick={() => setForm({ tipo: 'almuerzo', comida: null })}>
              <span className="icono-badge" aria-hidden>📤</span>
              <span className="texto">
                <span className="titulo">Registrar salida de víveres</span>
                <span className="subtitulo">Consumo de productos por día · {sel.cocina.nombre}</span>
              </span>
              <span className="flecha" aria-hidden>➔</span>
            </button>
          </div>
        ) : (
          <>
            <div className="surt-rotulo">¿Qué comida vas a cargar?</div>
            <div className="comida-tipos">
              {TIPOS.map((t) => {
                const ya = hoyComidas.find((c) => c.tipo_comida === t);
                return (
                  <button key={t} type="button" className={`surt-btn${ya ? ' hecha' : ''}`} onClick={() => setForm({ tipo: t, comida: null })}>
                    <span className="icono" aria-hidden>{EMOJI_COMIDA[t]}</span>
                    <span className="texto">
                      <span>{labelTipoComida(t)}</span>
                      <small>{ya ? `Hoy · ${num(ya.platos)} pers.` : 'Sin cargar hoy'}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )
      )}
      {sel && !eligiendoCentro && !form && (
        <div className="comida-accesos">
          <button type="button" className="btn btn-ghost" onClick={() => setModalRecetas(true)}>
            📖 Recetas{recetas.length > 0 ? ` (${recetas.length})` : ''}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setModalStock(true)}>
            📦 Stock
          </button>
        </div>
      )}
      {sel && !eligiendoCentro && !canWrite && (
        <div className="aviso warning sm" style={{ margin: '.75rem 0' }}>
          <span className="aviso-icono">👁</span>
          <div>Tu rol solo puede ver. Para cargar movimientos hace falta escritura en Alimentación.</div>
        </div>
      )}
      {sel && !eligiendoCentro && !sel.almacenNombre && (
        <div className="aviso warning sm" style={{ margin: '.75rem 0' }}>
          <span className="aviso-icono">⚠</span>
          <div>{esResguardoSel ? 'Este resguardo' : 'Esta cocina'} no tiene almacén vinculado: se asigna desde la PC.</div>
        </div>
      )}

      {sel && !eligiendoCentro && form && (
        <FormularioComida key={`${sel.cocina.id}-${form.tipo}-${form.comida?.id ?? 'nueva'}`}
          tipoInicial={form.tipo} comida={form.comida} cocinaId={sel.cocina.id} cocinaNombre={sel.cocina.nombre}
          almacen={sel.almacenNombre} actor={actor} actorName={actorName} resguardo={esResguardoSel}
          recetas={recetas} portadas={portadas}
          onCancel={() => setForm(null)}
          onSaved={async (id) => { setForm(null); await reloadComidas(sel.cocina.id).catch(() => {}); setDetalleId(id); }} />
      )}

      {sel && !eligiendoCentro && (
        <section
          className="surt-lista"
          onTouchStart={(e) => { swipeX.current = e.touches[0]?.clientX ?? null; }}
          onTouchEnd={(e) => {
            if (swipeX.current == null) return;
            const dx = (e.changedTouches[0]?.clientX ?? swipeX.current) - swipeX.current;
            swipeX.current = null;
            if (Math.abs(dx) < 55) return;
            if (dx < 0 && paginaActual < totalPaginas) setPaginaHist((p) => Math.min(totalPaginas, p + 1));
            if (dx > 0 && paginaActual > 1) setPaginaHist((p) => Math.max(1, p - 1));
          }}
        >
          <div className="comida-hist-head">
            <h2 style={{ margin: 0 }}>{esResguardoSel ? `Salidas · ${sel.cocina.nombre}` : `Últimas comidas · ${sel.cocina.nombre}`}</h2>
            {comidas.length > 0 && (
              <span className="muted" style={{ fontSize: '.78rem' }}>
                {comidas.length} {comidas.length === 1 ? 'registro' : 'registros'}
              </span>
            )}
          </div>
          {totalPaginas > 1 && (
            <div className="comida-pag-nav comida-pag-top">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={paginaActual <= 1}
                onClick={() => setPaginaHist((p) => Math.max(1, p - 1))}
                aria-label="Página anterior"
              >
                ←
              </button>
              <span className="comida-pag-info">
                Pág. {paginaActual}/{totalPaginas} · desliza ↔
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={paginaActual >= totalPaginas}
                onClick={() => setPaginaHist((p) => Math.min(totalPaginas, p + 1))}
                aria-label="Página siguiente"
              >
                →
              </button>
            </div>
          )}
          {cargandoComidas && <CargaModulo tipo="telefono" etiqueta="Cargando comidas de la cocina seleccionada…" />}
          {errorComidas === selId && <p role="alert">No se pudieron cargar las comidas. <button className="btn btn-ghost" onClick={() => void reloadComidas(selId)}>Reintentar</button></p>}
          {!cargandoComidas && errorComidas !== selId && !comidas.length && (
            <div className="card" style={{ padding: '1.4rem 1rem', textAlign: 'center', background: 'var(--surface-2)', border: '1px dashed var(--border)', borderRadius: 'var(--r-md)', margin: '.5rem 0' }}>
              <span style={{ fontSize: '1.8rem', display: 'block', marginBottom: '.35rem' }}>{esResguardoSel ? '📦' : '🍳'}</span>
              <div style={{ fontWeight: 600, fontSize: '.95rem', color: 'var(--text)' }}>
                {esResguardoSel ? 'Sin salidas registradas todavía' : 'Sin comidas cargadas todavía'}
              </div>
              <small className="muted" style={{ display: 'block', marginTop: '.3rem', fontSize: '.82rem' }}>
                {esResguardoSel ? 'Toca "Registrar salida de víveres" para descontar los productos consumidos.' : 'Elige un servicio arriba para cargar la primera comida.'}
              </small>
            </div>
          )}
          {!cargandoComidas && errorComidas !== selId && (
            <div key={paginaActual} className="comida-page-anim">
              {comidasPagina.map((c) => {
                const n = fotos.get(c.id) ?? 0;
                return (
                  <button key={c.id} type="button" className="surt-mov" onClick={() => setDetalleId(c.id)}>
                    <span className="icono" aria-hidden>{esResguardoSel ? '📤' : EMOJI_COMIDA[c.tipo_comida]}</span>
                    <span style={{ minWidth: 0 }}>
                      <div className="titulo">{esResguardoSel ? `Salida · ${fechaComidaTexto(c.at)}` : `${labelTipoComida(c.tipo_comida)} · ${fechaComidaTexto(c.at)}`}</div>
                      <div className="sub">
                        {num((c.items ?? []).length)} {esResguardoSel ? 'producto(s)' : 'víver(es)'}{c.nota ? ` · ${c.nota}` : ''}{n > 0 ? ` · 📎 ${n}` : ''}
                      </div>
                    </span>
                    <span className="litros">{esResguardoSel ? `📦 ${num((c.items ?? []).length)} prod.` : `👥 ${num(c.platos)}`}</span>
                  </button>
                );
              })}
            </div>
          )}
          {comidas.length >= HISTORIAL_TELEFONO && (
            <p className="muted" style={{ fontSize: '.85rem', marginTop: '.45rem' }}>Acá se ven las últimas {HISTORIAL_TELEFONO}. El libro completo está en Control de Alimentación en la PC.</p>
          )}
        </section>
      )}

      {detalle && sel && (
        <DetalleComida comida={detalle} cocinaNombre={sel.cocina.nombre} canWrite={canWrite} actor={actor} actorName={actorName}
          fotos={fotos.get(detalle.id) ?? 0} resguardo={esResguardoSel}
          onClose={() => setDetalleId(null)}
          onEditar={() => { setDetalleId(null); setForm({ tipo: detalle.tipo_comida, comida: detalle }); }}
          onBorrada={async () => { setDetalleId(null); await reloadComidas(sel.cocina.id).catch(() => {}); }} />
      )}

      {modalRecetas && sel && (
        <RecetasCatalogoModal
          recetas={recetas}
          portadas={portadas}
          viveres={viveresSel}
          canWrite={canWrite}
          actor={actor}
          actorName={actorName}
          grande
          onClose={() => setModalRecetas(false)}
          onChanged={reloadRecetas}
        />
      )}

      {modalStock && sel && (
        <StockMovilModal
          cocinaId={sel.cocina.id}
          cocinaNombre={sel.cocina.nombre}
          viveres={viveresSel}
          actor={actor}
          actorName={actorName}
          onClose={() => setModalStock(false)}
        />
      )}
    </div>
  );
}

/* ───────────── Formulario: personas, consumo, fecha y fotos ───────────── */
function FormularioComida({ tipoInicial, comida, cocinaId, cocinaNombre, almacen, actor, actorName, resguardo, recetas, portadas, onCancel, onSaved }: {
  tipoInicial: TipoComida; comida: CocinaComida | null; cocinaId: string; cocinaNombre: string; almacen: string | null;
  actor: string; actorName: string | null; resguardo?: boolean; recetas: CocinaReceta[]; portadas: Record<string, string>;
  onCancel: () => void; onSaved: (comidaId: string) => Promise<void>;
}) {
  const hoy = hoyVE();
  const [tipo, setTipo] = useState<TipoComida>(tipoInicial);
  const [fecha, setFecha] = useState(comida ? diaVE(comida.at) : hoy);
  const [personas, setPersonas] = useState(comida ? String(comida.platos) : (resguardo ? '1' : ''));
  const [nota, setNota] = useState(comida?.nota ?? '');
  const [viveres, setViveres] = useState<ViverDisponible[]>([]);
  const [buscar, setBuscar] = useState('');
  // Lo elegido, en el orden en que se fue agregando: productoId → cantidad (texto).
  const [items, setItems] = useState<{ id: string; cant: string }[]>(
    () => (comida?.items ?? []).map((it) => ({ id: it.producto_id, cant: String(it.cantidad) })));
  const [archivos, setArchivos] = useState<File[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [etapa, setEtapa] = useState<'comida' | 'fotos'>('comida');
  const [error, setError] = useState<string | null>(null);
  const [selectorRecetaOpen, setSelectorRecetaOpen] = useState(false);
  const [recetaElegida, setRecetaElegida] = useState<CocinaReceta | null>(null);

  useEffect(() => { listViveresGlobal(almacen).then(setViveres).catch(() => setViveres([])); }, [almacen]);
  // Si en la PC dan de baja (o alta) un víver, el buscador del teléfono lo refleja al instante.
  useRealtime(['productos', 'existencias'], () => { listViveresGlobal(almacen).then(setViveres).catch(() => {}); });
  useRealtime(['categorias_cocina'], () => { void recargarCategoriasCocina().then(() => listViveresGlobal(almacen)).then(setViveres).catch(() => {}); });
  const mapV = useMemo(() => new Map(viveres.map((v) => [v.producto.id, v])), [viveres]);
  const elegidos = useMemo(() => new Set(items.map((i) => i.id)), [items]);
  /* Lo que la comida que se edita ya consumió vuelve al guardar: cuenta como disponible. */
  const cantidadPrevia = useMemo(
    () => new Map((comida?.items ?? []).map((it) => [it.producto_id, Number(it.cantidad) || 0] as const)),
    [comida],
  );
  const disponibleDe = (id: string) => Math.round(((mapV.get(id)?.stock ?? 0) + (cantidadPrevia.get(id) ?? 0)) * 100) / 100;
  // Las sugerencias son solo víveres CON stock: uno en cero no se puede cocinar y
  // ofrecerlo era invitar a descontar lo que no hay. Los agotados que coinciden se
  // nombran abajo, en gris, para que quede claro que existen pero no alcanzan.
  const [sugerencias, agotados] = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    if (!q) return [[], []] as const;
    const coinciden = viveres.filter((v) => !elegidos.has(v.producto.id)
      && (v.producto.nombre.toLowerCase().includes(q) || (v.producto.sku ?? '').toLowerCase().includes(q)));
    return [
      coinciden.filter((v) => esSeleccionable(v.stock, cantidadPrevia.has(v.producto.id))).slice(0, 8),
      coinciden.filter((v) => !esSeleccionable(v.stock, cantidadPrevia.has(v.producto.id))).slice(0, 4),
    ] as const;
  }, [viveres, buscar, elegidos, cantidadPrevia]);

  function agregar(id: string) { setItems((xs) => [...xs, { id, cant: '' }]); setBuscar(''); }
  function setCant(id: string, cant: string) { setItems((xs) => xs.map((x) => (x.id === id ? { ...x, cant } : x))); }
  function quitar(id: string) { setItems((xs) => xs.filter((x) => x.id !== id)); }

  function aplicarReceta(r: CocinaReceta) {
    setSelectorRecetaOpen(false);
    setRecetaElegida(r);
    if (r.tipo_sugerido && !comida && !resguardo) setTipo(r.tipo_sugerido);
    const next: { id: string; cant: string }[] = [];
    const sinStock: string[] = [];
    for (const it of r.items ?? []) {
      const v = mapV.get(it.producto_id);
      if (v && esSeleccionable(v.stock, cantidadPrevia.has(it.producto_id))) {
        next.push({ id: it.producto_id, cant: '' });
      } else {
        sinStock.push(it.nombre);
      }
    }
    setItems(next);
    if (sinStock.length) {
      toast(`Receta «${r.nombre}» aplicada · sin stock en este centro: ${sinStock.join(', ')}`, 'warning');
    } else {
      toast(`Receta «${r.nombre}» aplicada · ingresa las cantidades`, 'success');
    }
  }

  async function guardar(e: FormEvent) {
    e.preventDefault(); setError(null);
    const nPersonas = resguardo ? 1 : (Number(personas) || 0);
    const lineas = items.map((x) => ({ producto_id: x.id, cantidad: Number(String(x.cant).replace(',', '.')) || 0 }));
    if (!resguardo && nPersonas <= 0) { setError('Indicá cuántas personas comieron.'); return; }
    if (!lineas.length) {
      setError(resguardo ? 'Agregá los productos consumidos: buscá cada producto y poné la cantidad.' : 'Agregá lo que se consumió: buscá cada víver y poné la cantidad.');
      return;
    }
    if (lineas.some((l) => l.cantidad <= 0)) {
      setError(resguardo ? 'Falta la cantidad de algún producto (o quitalo con ✕).' : 'Falta la cantidad de algún víver (o quitalo con ✕).');
      return;
    }
    if (!fecha || fecha > hoy) { setError('La fecha no puede ser posterior a hoy.'); return; }
    // Nada por encima de lo que hay: el aviso dice el víver, lo pedido y lo que hay.
    const paraConsumo = new Map<string, ViverParaConsumo>(viveres.map((v) => [v.producto.id, {
      producto_id: v.producto.id, nombre: v.producto.nombre, unidad: v.producto.unidad ?? '', stock: v.stock, almacen: v.almacenMasStock,
    }]));
    const excesos = excesosDeConsumo(lineas, paraConsumo, cantidadPrevia);
    if (excesos.length) { setError(mensajeExcesos(excesos, num)); return; }
    setGuardando(true); setEtapa('comida');
    try {
      const payload = { tipoComida: tipo, platos: nPersonas, items: lineas, nota: nota.trim() || null, cocinaId, almacen, fecha, actor, actorName };
      const guardada = comida ? await editarComida(comida.id, payload) : await crearComida(payload);
      // Las fotos se suben recién ahora: van colgadas del id de la comida.
      if (archivos.length) {
        setEtapa('fotos');
        const { fallos } = await subirFotos(guardada.id, archivos, actor, MODULO_ADJUNTO_COMIDA);
        for (const f of fallos) toast(`Salida guardada, pero una foto no se pudo subir: ${f}`, 'error');
      }
      toast(resguardo ? `Salida ${comida ? 'actualizada' : 'registrada'} · ${cocinaNombre}` : `${labelTipoComida(tipo)} ${comida ? 'actualizado' : 'registrado'} · ${cocinaNombre}`, 'success');
      await onSaved(guardada.id);
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar.'); }
    finally { setGuardando(false); }
  }

  return (
    <form className="surt-form card" onSubmit={guardar}>
      <div className="surt-form-titulo">
        <span className="icono" aria-hidden>{resguardo ? '📤' : EMOJI_COMIDA[tipo]}</span>
        <div>
          <strong>{resguardo
            ? (comida ? `Editar salida · ${comida.codigo}` : 'Registrar salida de víveres')
            : (comida ? `Editar ${labelTipoComida(tipo).toLowerCase()} · ${comida.codigo}` : labelTipoComida(tipo))}</strong>
          <div className="muted" style={{ fontSize: '.85rem' }}>{cocinaNombre}{almacen ? ` · descuenta de ${almacen}` : ''}</div>
        </div>
      </div>

      {error && <div className="aviso danger"><span className="aviso-icono">⛔</span><div>{error}</div></div>}

      {!resguardo && (
        <div className="surt-campo">
          <label>Servicio</label>
          <div className="surt-grid3">
            {TIPOS.map((t) => (
              <button key={t} type="button" className={`btn btn-grande ${tipo === t ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTipo(t)}>
                {EMOJI_COMIDA[t]} {labelTipoComida(t)}
              </button>
            ))}
          </div>
        </div>
      )}

      {resguardo ? (
        <div className="surt-campo">
          <label htmlFor="com-fecha">📅 Fecha de consumo</label>
          <input id="com-fecha" className="input surt-input" type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
          {fecha && fecha !== hoy && <small className="muted">Día anterior: se carga con fecha {fecha.split('-').reverse().join('/')}.</small>}
        </div>
      ) : (
        <div className="surt-grid2">
          <div className="surt-campo">
            <label htmlFor="com-personas">👥 Personas</label>
            <input id="com-personas" className="input surt-input surt-litros" type="number" inputMode="numeric" min={1} step={1}
              value={personas} onChange={(e) => setPersonas(e.target.value)} placeholder="0" autoFocus={!comida} required />
          </div>
          <div className="surt-campo">
            <label htmlFor="com-fecha">📅 Fecha</label>
            <input id="com-fecha" className="input surt-input" type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
            {fecha && fecha !== hoy && <small className="muted">Día anterior: se carga con fecha {fecha.split('-').reverse().join('/')}.</small>}
          </div>
        </div>
      )}

      {!resguardo && recetas.length > 0 && (
        <div className="surt-campo">
          <label>📖 Receta (opcional)</label>
          {recetaElegida ? (
            <div className="coc-rec-selected">
              <div className="coc-rec-sel-thumb">
                {recetaElegida.foto_path && portadas[recetaElegida.foto_path] ? (
                  <img src={portadas[recetaElegida.foto_path]} alt={recetaElegida.nombre} />
                ) : (
                  <span aria-hidden="true">🍽</span>
                )}
              </div>
              <div className="coc-rec-sel-body">
                <div className="coc-rec-sel-name">{recetaElegida.nombre}</div>
                <div className="coc-rec-sel-meta">{(recetaElegida.items ?? []).length} artículo(s) · cantidades vacías</div>
              </div>
              <div className="coc-rec-sel-acts">
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelectorRecetaOpen(true)}>Cambiar</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRecetaElegida(null)} title="Quitar receta">✕</button>
              </div>
            </div>
          ) : (
            <button type="button" className="coc-rec-launcher" onClick={() => setSelectorRecetaOpen(true)}>
              <span className="coc-rec-launcher-ic" aria-hidden="true">📖</span>
              <span className="coc-rec-launcher-body">
                <strong>Elegir receta del catálogo ({recetas.length})</strong>
                <small>Precarga los víveres habituales con cantidad vacía</small>
              </span>
              <span className="coc-rec-launcher-go" aria-hidden="true">→</span>
            </button>
          )}
        </div>
      )}

      <div className="surt-campo">
        <label htmlFor="com-buscar">{resguardo ? `📦 Productos consumidos por día (${items.length})` : `📦 Consumo (${items.length})`}</label>
        <input id="com-buscar" className="input surt-input" value={buscar} onChange={(e) => setBuscar(e.target.value)}
          placeholder={resguardo ? '🔍 Buscá el producto consumido/despachado…' : '🔍 Buscá el víver (arroz, pollo, aceite…)'} autoComplete="off" />
        {!!sugerencias.length && (
          <div className="surt-sugerencias" style={{ display: 'grid', gap: '.3rem', marginTop: '.35rem' }}>
            {sugerencias.map((v) => (
              <button key={v.producto.id} type="button" className="btn btn-ghost" style={{ justifyContent: 'space-between', textAlign: 'left' }}
                onClick={() => agregar(v.producto.id)}>
                <span>＋ {v.producto.nombre}</span>
                <small className="muted">{num(v.stock)} {v.producto.unidad}</small>
              </button>
            ))}
          </div>
        )}
        {!!agotados.length && (
          <small className="muted" style={{ display: 'block', marginTop: '.3rem', opacity: 0.8 }}>
            Sin stock (no se pueden elegir): {agotados.map((v) => v.producto.nombre).join(' · ')}
          </small>
        )}
        {buscar.trim() && !sugerencias.length && !agotados.length && <small className="muted">Ningún víver de este centro coincide.</small>}
        {!!items.length && (
          <div style={{ display: 'grid', gap: '.4rem', marginTop: '.5rem' }}>
            {items.map((x) => {
              const v = mapV.get(x.id);
              const cant = Number(String(x.cant).replace(',', '.')) || 0;
              const disponible = disponibleDe(x.id);
              const excede = !!v && cant > disponible;
              return (
                <div key={x.id} className="card" style={{ margin: 0, padding: '.45rem .6rem', display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '.95rem' }}>{v?.producto.nombre ?? comida?.items.find((it) => it.producto_id === x.id)?.nombre ?? 'Víver'}</div>
                    <small className="muted" style={{ color: excede ? 'var(--danger)' : undefined }}>
                      hay {num(disponible)} {v?.producto.unidad ?? ''}{excede ? ' · supera lo que hay: no se puede guardar' : ''}
                    </small>
                  </div>
                  <input className="input surt-input" type="number" inputMode="decimal" step="any" min={0} value={x.cant}
                    onChange={(e) => setCant(x.id, e.target.value)} placeholder={v?.producto.unidad ?? 'cant.'}
                    aria-label={`Cantidad de ${v?.producto.nombre ?? 'víver'}`} style={{ width: 96, textAlign: 'right' }} />
                  <button type="button" className="btn btn-icon btn-ghost" title="Quitar" onClick={() => quitar(x.id)}>✕</button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="surt-campo">
        <label htmlFor="com-nota">📝 Nota (opcional)</label>
        <input id="com-nota" className="input surt-input" value={nota} onChange={(e) => setNota(e.target.value)} placeholder={resguardo ? 'Detalle de la salida o consumo…' : 'Pollo guisado con arroz…'} />
      </div>

      {!comida && <SelectorFotos archivos={archivos} onChange={setArchivos} titulo={resguardo ? '📷 Fotos de la salida / soporte (hasta 4)' : '📷 Fotos del servicio (hasta 4)'} />}
      {comida && <small className="muted">Las fotos se agregan o quitan desde el detalle del movimiento.</small>}

      <button type="submit" className="btn btn-primary surt-guardar" disabled={guardando}>
        {guardando
          ? (etapa === 'fotos' ? `Subiendo ${archivos.length === 1 ? 'la foto' : `${archivos.length} fotos`}…` : 'Guardando…')
          : `✔ ${comida ? 'Guardar cambios' : (resguardo ? 'Registrar salida' : `Registrar ${labelTipoComida(tipo).toLowerCase()}`)}`}
      </button>
      <button type="button" className="btn btn-ghost btn-grande" onClick={onCancel} disabled={guardando}>Cancelar</button>

      {selectorRecetaOpen && (
        <RecetasCatalogoModal
          recetas={recetas}
          portadas={portadas}
          viveres={viveres.map((v) => ({ ...v.producto, stock: v.stock }))}
          canWrite={false}
          grande
          soloSeleccion
          filtroTipoInicial={tipo}
          onClose={() => setSelectorRecetaOpen(false)}
          onUsarReceta={aplicarReceta}
        />
      )}
    </form>
  );
}

/* ───────────── Detalle: WhatsApp, fotos, editar y borrar ───────────── */
function DetalleComida({ comida, cocinaNombre, canWrite, actor, actorName, fotos, resguardo, onClose, onEditar, onBorrada }: {
  comida: CocinaComida; cocinaNombre: string; canWrite: boolean; actor: string; actorName: string | null; fotos: number;
  resguardo?: boolean; onClose: () => void; onEditar: () => void; onBorrada: () => Promise<void>;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const texto = mensajeComida(comida, { cocina: cocinaNombre, fotos, esResguardo: resguardo });
  const titulo = resguardo
    ? `📤 Salida · ${fechaComidaTexto(comida.at)}`
    : `${EMOJI_COMIDA[comida.tipo_comida]} ${labelTipoComida(comida.tipo_comida)} · ${fechaComidaTexto(comida.at)}`;

  async function copiar() {
    try { await navigator.clipboard.writeText(texto); toast('Mensaje copiado', 'success'); }
    catch { toast('No se pudo copiar solo. Mantené presionado el texto para copiarlo.', 'warning'); }
  }

  async function borrar() {
    setBorrando(true);
    try {
      await eliminarComida(comida.id, actor, actorName);
      toast(resguardo ? 'Salida eliminada · el consumo volvió al inventario' : 'Comida eliminada · el consumo volvió al inventario', 'success');
      await onBorrada();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error');
      setBorrando(false);
    }
  }

  // La confirmación ocupa todo el modal y sus botones van en el pie, donde está el dedo.
  if (confirmando) {
    return (
      <Modal title={resguardo ? '🗑 Eliminar salida' : '🗑 Eliminar comida'} size="md" onClose={() => { if (!borrando) setConfirmando(false); }}
        footer={<>
          <button type="button" className="btn btn-ghost btn-grande" onClick={() => setConfirmando(false)} disabled={borrando}>↩ NO, VOLVER</button>
          <button type="button" className="btn btn-peligro btn-grande" onClick={() => void borrar()} disabled={borrando}>
            {borrando ? 'Eliminando…' : '🗑 SÍ, ELIMINAR'}
          </button>
        </>}>
        <div className="surt-confirmar">
          <strong style={{ fontSize: '1.15rem', display: 'block' }}>
            {resguardo
              ? `¿Eliminar la salida de víveres del ${fechaComidaTexto(comida.at)}?`
              : `¿Eliminar el ${labelTipoComida(comida.tipo_comida).toLowerCase()} del ${fechaComidaTexto(comida.at)} (${num(comida.platos)} personas)?`}
          </strong>
          <div className="muted" style={{ marginTop: '.7rem', fontSize: '.95rem' }}>
            Lo consumido <strong>vuelve al inventario</strong> y se borran sus fotos. <strong>No se puede deshacer.</strong> Se refleja al instante en la PC.
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={titulo} size="md" onClose={() => { if (!borrando) onClose(); }}
      footer={<>
        {canWrite && <button className="btn btn-danger btn-grande" onClick={() => setConfirmando(true)}>🗑 Eliminar</button>}
        {canWrite && <button className="btn btn-ghost btn-grande" onClick={onEditar}>✎ Editar</button>}
        <button className="btn btn-primary btn-grande" onClick={onClose}>Cerrar</button>
      </>}>
      <div className="surt-detalle">
        <div className="surt-fila"><span className="muted">{resguardo ? 'Resguardo' : 'Cocina'}</span><span>{cocinaNombre}</span></div>
        {!resguardo && <div className="surt-fila"><span className="muted">Personas</span><span>{num(comida.platos)}</span></div>}
        <div className="surt-fila"><span className="muted">Código</span><span>{comida.codigo}</span></div>
        {comida.nota && <div className="surt-fila"><span className="muted">Nota</span><span>{comida.nota}</span></div>}
        <div className="surt-fila"><span className="muted">Registrado</span><span>{dateTime(comida.created_at ?? comida.at)}{comida.actor_name || comida.actor ? <> · <NombreUsuario nombre={comida.actor_name} correo={comida.actor} /></> : null}</span></div>
      </div>
      <div className="surt-rotulo">{resguardo ? '📦 Productos consumidos' : '📦 Consumo'}</div>
      <div className="surt-detalle">
        {(comida.items ?? []).map((it) => (
          <div key={it.producto_id} className="surt-fila"><span>{it.nombre}</span><span>{num(it.cantidad)} {it.unidad}</span></div>
        ))}
      </div>

      <div className="surt-rotulo">Avisar</div>
      <div className="surt-grid2">
        <button type="button" className="btn btn-ghost btn-grande" onClick={() => void copiar()}>📋 Copiar mensaje</button>
        <a className="btn btn-primary btn-grande" href={enlaceWhatsapp(texto)} target="_blank" rel="noopener noreferrer"
          onClick={(e) => {
            // En el teléfono va por la hoja de compartir (el texto llega exacto); en la PC, el enlace.
            if (!puedeCompartir()) return;
            e.preventDefault();
            void compartirMovimiento(texto);
          }}>
          💬 Enviar por WhatsApp
        </a>
      </div>
      <pre className="surt-mensaje">{texto}</pre>

      <FotosDelMovimiento movId={comida.id} actor={actor} soloLectura={!canWrite} modulo={MODULO_ADJUNTO_COMIDA}
        sinFotosTexto={resguardo ? 'Esta salida no tiene fotos.' : 'Esta comida no tiene fotos.'} />
    </Modal>
  );
}
