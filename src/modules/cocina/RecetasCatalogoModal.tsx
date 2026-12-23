/* ============================================================
   MGG · Cocina · Catálogo digital de Recetas compartidas

   Se reutiliza en PC (📖 Recetas) y en Teléfono (📖 Recetas).
   Cada receta admite 1 imagen de portada opcional (bucket privado `combustible-adjuntos`, carpeta `cocina-recetas/`).
   Al usar una receta en un registro de comida, las cantidades arrancan vacías.
   ============================================================ */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { EmptyState } from '@/shared/ui/EmptyState';
import { toast } from '@/shared/ui/Toast';
import { norm } from '@/shared/lib/texto';
import type { Producto, TipoComida } from '@/shared/lib/types';
import { TIPOS_COMIDA, labelTipoComida } from './cocina.repository';
import {
  actualizarRecetaCocina,
  crearRecetaCocina,
  eliminarRecetaCocina,
  type CocinaReceta,
  type RecetaItem,
} from './cocinaRecetas.repository';

export function RecetasCatalogoModal({
  recetas,
  portadas,
  viveres,
  canWrite,
  actor = '',
  actorName,
  onClose,
  onChanged,
  onUsarReceta,
  grande = false,
  soloSeleccion = false,
  filtroTipoInicial = '',
}: {
  recetas: CocinaReceta[];
  portadas: Record<string, string>;
  viveres: Producto[];
  canWrite: boolean;
  actor?: string;
  actorName?: string | null;
  onClose: () => void;
  onChanged?: () => Promise<void>;
  onUsarReceta?: (receta: CocinaReceta) => void;
  grande?: boolean;
  /** Modo selector visual desde el formulario de comida: solo elige receta con foto y búsqueda. */
  soloSeleccion?: boolean;
  filtroTipoInicial?: TipoComida | '';
}) {
  const [buscar, setBuscar] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<TipoComida | ''>(() =>
    filtroTipoInicial && recetas.some((r) => r.tipo_sugerido === filtroTipoInicial) ? filtroTipoInicial : '',
  );
  const [editando, setEditando] = useState<CocinaReceta | null>(null);
  const [creando, setCreando] = useState(false);
  const [aEliminar, setAEliminar] = useState<CocinaReceta | null>(null);
  const [eliminando, setEliminando] = useState(false);

  const filtradas = useMemo(() => {
    const q = norm(buscar).trim();
    return recetas.filter((r) => {
      if (filtroTipo && r.tipo_sugerido && r.tipo_sugerido !== filtroTipo) return false;
      if (filtroTipo && !r.tipo_sugerido) return false;
      if (!q) return true;
      return norm(`${r.nombre} ${r.tipo_sugerido ?? ''} ${(r.items ?? []).map((i) => i.nombre).join(' ')}`).includes(q);
    });
  }, [recetas, buscar, filtroTipo]);

  const conteosTipo = useMemo(() => {
    const c: Record<string, number> = { '': recetas.length };
    for (const t of TIPOS_COMIDA) c[t.value] = 0;
    for (const r of recetas) {
      if (r.tipo_sugerido && r.tipo_sugerido in c) c[r.tipo_sugerido] += 1;
    }
    return c;
  }, [recetas]);

  async function confirmarEliminar() {
    if (!aEliminar) return;
    setEliminando(true);
    try {
      await eliminarRecetaCocina(aEliminar);
      toast(`Receta «${aEliminar.nombre}» eliminada`, 'success');
      setAEliminar(null);
      await onChanged?.();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo eliminar la receta', 'error');
    } finally {
      setEliminando(false);
    }
  }

  if (!soloSeleccion && (creando || editando)) {
    return (
      <RecetaFormModal
        key={editando?.id ?? 'nueva-receta'}
        editar={editando}
        portadaActual={editando?.foto_path ? portadas[editando.foto_path] ?? null : null}
        viveres={viveres}
        actor={actor}
        actorName={actorName}
        onCancel={() => { setCreando(false); setEditando(null); }}
        onSaved={async () => {
          setCreando(false);
          setEditando(null);
          await onChanged?.();
        }}
      />
    );
  }

  return (
    <Modal
      key={soloSeleccion ? 'recetas-selector' : 'recetas-catalogo'}
      className="coc-modal"
      title={soloSeleccion ? '📖 Seleccionar receta (opcional)' : '📖 Recetas de cocina'}
      size="lg"
      minimizable={!grande && !soloSeleccion}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {soloSeleccion ? 'Continuar sin receta' : 'Cerrar'}
          </button>
          {!soloSeleccion && canWrite && (
            <button type="button" className="btn btn-primary" onClick={() => setCreando(true)}>
              + Nueva receta
            </button>
          )}
        </>
      }
    >
      <div className="coc-rec-toolbar">
        <input
          className="input"
          type="search"
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
          placeholder="🔍 Buscar receta o artículo…"
          style={{ flex: '1 1 220px' }}
        />
        <span className="coc-st coc-st-muted">
          {filtradas.length} {filtradas.length === 1 ? 'receta' : 'recetas'}
        </span>
      </div>

      {recetas.length > 0 && (
        <div className="coc-rec-filters" role="tablist" aria-label="Filtrar recetas por servicio">
          <button
            type="button"
            role="tab"
            aria-selected={filtroTipo === ''}
            className={`coc-rec-filter${filtroTipo === '' ? ' active' : ''}`}
            onClick={() => setFiltroTipo('')}
          >
            Todas ({conteosTipo['']})
          </button>
          {TIPOS_COMIDA.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={filtroTipo === t.value}
              className={`coc-rec-filter${filtroTipo === t.value ? ' active' : ''}`}
              onClick={() => setFiltroTipo(t.value)}
            >
              <span aria-hidden="true">{t.icon}</span> {t.label} ({conteosTipo[t.value] ?? 0})
            </button>
          ))}
        </div>
      )}

      {!soloSeleccion && aEliminar && (
        <div className="coc-m-callout danger" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.6rem', flexWrap: 'wrap' }}>
          <span>¿Eliminar la receta <strong>{aEliminar.nombre}</strong>? Esto no afecta comidas ya registradas.</span>
          <span style={{ display: 'inline-flex', gap: '.4rem' }}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAEliminar(null)} disabled={eliminando}>Cancelar</button>
            <button type="button" className="btn btn-sm btn-danger" onClick={() => void confirmarEliminar()} disabled={eliminando}>
              {eliminando ? 'Eliminando…' : 'Eliminar'}
            </button>
          </span>
        </div>
      )}

      {!filtradas.length ? (
        <EmptyState
          icon="📖"
          message={recetas.length
            ? filtroTipo
              ? 'No hay recetas para este filtro. Prueba con «Todas».'
              : 'No hay recetas que coincidan con la búsqueda.'
            : canWrite && !soloSeleccion
              ? 'Todavía no hay recetas creadas. Crea la primera para agilizar el registro de comidas.'
              : 'Todavía no hay recetas registradas.'}
        />
      ) : (
        <div className={`coc-rec-grid${grande ? ' movil' : ''}`}>
          {filtradas.map((r) => {
            const url = r.foto_path ? portadas[r.foto_path] : null;
            const nItems = (r.items ?? []).length;
            const tipoInfo = r.tipo_sugerido ? TIPOS_COMIDA.find((t) => t.value === r.tipo_sugerido) : null;
            if (soloSeleccion && onUsarReceta) {
              return (
                <button
                  key={r.id}
                  type="button"
                  className="coc-rec-card selectable"
                  onClick={() => onUsarReceta(r)}
                >
                  <div className="coc-rec-cover">
                    {url ? (
                      <img src={url} alt={`Portada de ${r.nombre}`} />
                    ) : (
                      <span className="coc-rec-placeholder" aria-hidden="true">🍽</span>
                    )}
                    {tipoInfo && r.tipo_sugerido && (
                      <span className="coc-rec-badge">{tipoInfo.icon} {labelTipoComida(r.tipo_sugerido)}</span>
                    )}
                  </div>
                  <div className="coc-rec-body">
                    <div className="coc-rec-title">{r.nombre}</div>
                    <div className="coc-rec-meta">
                      {nItems} {nItems === 1 ? 'artículo' : 'artículos'}
                      {r.items?.length ? ` · ${r.items.slice(0, 3).map((i) => i.nombre).join(', ')}${r.items.length > 3 ? '…' : ''}` : ''}
                    </div>
                    <div className="coc-rec-pick-cta">Usar esta receta →</div>
                  </div>
                </button>
              );
            }
            return (
              <div key={r.id} className="coc-rec-card">
                <div className="coc-rec-cover">
                  {url ? (
                    <img src={url} alt={`Portada de ${r.nombre}`} />
                  ) : (
                    <span className="coc-rec-placeholder" aria-hidden="true">🍽</span>
                  )}
                  {tipoInfo && r.tipo_sugerido && (
                    <span className="coc-rec-badge">{tipoInfo.icon} {labelTipoComida(r.tipo_sugerido)}</span>
                  )}
                </div>
                <div className="coc-rec-body">
                  <div className="coc-rec-title">{r.nombre}</div>
                  <div className="coc-rec-meta">
                    {nItems} {nItems === 1 ? 'artículo' : 'artículos'}
                    {r.items?.length ? ` · ${r.items.slice(0, 3).map((i) => i.nombre).join(', ')}${r.items.length > 3 ? '…' : ''}` : ''}
                  </div>
                  <div className="coc-rec-acts">
                    {onUsarReceta && (
                      <button type="button" className="btn btn-sm btn-primary" style={{ flex: 1 }} onClick={() => onUsarReceta(r)}>
                        Usar receta
                      </button>
                    )}
                    {canWrite && (
                      <>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditando(r)} title="Editar receta">
                          Editar
                        </button>
                        <button type="button" className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => setAEliminar(r)} title="Eliminar receta">
                          ✕
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

/* ───────── Crear / editar una receta ───────── */

function RecetaFormModal({
  editar,
  portadaActual,
  viveres,
  actor,
  actorName,
  onCancel,
  onSaved,
}: {
  editar: CocinaReceta | null;
  portadaActual: string | null;
  viveres: Producto[];
  actor: string;
  actorName?: string | null;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const esEdicion = !!editar;
  const [nombre, setNombre] = useState(editar?.nombre ?? '');
  const [tipoSugerido, setTipoSugerido] = useState<TipoComida | ''>(editar?.tipo_sugerido ?? '');
  const [sel, setSel] = useState<Record<string, RecetaItem>>(() =>
    Object.fromEntries((editar?.items ?? []).map((it) => [it.producto_id, it])),
  );
  const [busqueda, setBusqueda] = useState('');
  const [fotoFile, setFotoFile] = useState<File | null>(null);
  const [quitarFoto, setQuitarFoto] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(portadaActual);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!fotoFile) return;
    const obj = URL.createObjectURL(fotoFile);
    setPreviewUrl(obj);
    return () => URL.revokeObjectURL(obj);
  }, [fotoFile]);

  const filtrados = useMemo(() => {
    const q = norm(busqueda).trim();
    if (!q) return viveres;
    return viveres.filter((p) => norm(`${p.nombre} ${p.sku} ${p.categoria ?? ''}`).includes(q));
  }, [viveres, busqueda]);

  const itemsSel = useMemo(() => Object.values(sel), [sel]);

  function toggleProducto(p: Producto) {
    setSel((prev) => {
      if (p.id in prev) {
        const next = { ...prev };
        delete next[p.id];
        return next;
      }
      return {
        ...prev,
        [p.id]: { producto_id: p.id, sku: p.sku, nombre: p.nombre, unidad: p.unidad ?? null },
      };
    });
  }

  function quitarItem(pid: string) {
    setSel((prev) => {
      const next = { ...prev };
      delete next[pid];
      return next;
    });
  }

  function elegirFoto(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('La portada debe ser una imagen (JPG, PNG o WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('La imagen de portada no puede superar 5 MB.');
      return;
    }
    setError(null);
    setQuitarFoto(false);
    setFotoFile(file);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!nombre.trim()) { setError('Indica el nombre de la receta.'); return; }
    if (!itemsSel.length) { setError('Agrega al menos un artículo a la receta.'); return; }
    setGuardando(true);
    try {
      const payload = {
        nombre: nombre.trim(),
        tipoSugerido: (tipoSugerido || null) as TipoComida | null,
        items: itemsSel,
        fotoFile,
        quitarFoto,
        actor,
        actorName,
      };
      if (editar) {
        await actualizarRecetaCocina(editar, payload);
        toast(`Receta «${payload.nombre}» actualizada`, 'success');
      } else {
        await crearRecetaCocina(payload);
        toast(`Receta «${payload.nombre}» creada`, 'success');
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la receta.');
      setGuardando(false);
    }
  }

  return (
    <Modal
      className="coc-modal"
      title={esEdicion ? `✏ Editar receta · ${editar?.nombre}` : 'Nueva receta'}
      size="lg"
      onClose={() => !guardando && onCancel()}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={guardando}>Cancelar</button>
          <button type="submit" form="cocina-receta-form" className="btn btn-primary" disabled={guardando}>
            {guardando ? 'Guardando…' : esEdicion ? 'Guardar cambios' : 'Crear receta'}
          </button>
        </>
      }
    >
      <form id="cocina-receta-form" onSubmit={submit}>
        {error && <div className="coc-m-callout danger"><strong>Error:</strong> {error}</div>}

        <div className="coc-rec-form-top">
          <div className="coc-rec-cover-edit">
            {previewUrl && !quitarFoto ? (
              <img src={previewUrl} alt="Vista previa de portada" />
            ) : (
              <span className="coc-rec-placeholder" aria-hidden="true">🖼</span>
            )}
            <div className="coc-rec-cover-btns">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => { elegirFoto(e.target.files?.[0] ?? null); e.target.value = ''; }}
              />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => fileRef.current?.click()}>
                {previewUrl && !quitarFoto ? 'Cambiar portada' : 'Subir portada'}
              </button>
              {previewUrl && !quitarFoto && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => { setFotoFile(null); setPreviewUrl(null); setQuitarFoto(true); }}
                >
                  Quitar
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gap: '.7rem', flex: 1, minWidth: 0 }}>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Nombre de la receta</label>
              <input
                className="input"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej.: Pasta con carne molida"
                required
              />
            </div>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Servicio sugerido <span className="muted">(opcional)</span></label>
              <select className="input" value={tipoSugerido} onChange={(e) => setTipoSugerido(e.target.value as TipoComida | '')}>
                <option value="">Cualquiera</option>
                {TIPOS_COMIDA.map((t) => (
                  <option key={t.value} value={t.value}>{t.icon} {t.label}</option>
                ))}
              </select>
            </div>
            <div className="coc-m-callout info" style={{ margin: 0 }}>
              Las cantidades no se guardan aquí: al usar la receta se precargan los artículos con <strong>cantidad vacía</strong> para ingresar el consumo real del día.
            </div>
          </div>
        </div>

        {itemsSel.length > 0 && (
          <div className="coc-rec-chips" style={{ marginBottom: '.7rem' }}>
            {itemsSel.map((it) => (
              <span key={it.producto_id} className="coc-rec-chip">
                {it.nombre}
                <button type="button" onClick={() => quitarItem(it.producto_id)} aria-label={`Quitar ${it.nombre}`}>✕</button>
              </span>
            ))}
          </div>
        )}

        <div className="form-row" style={{ marginBottom: 0 }}>
          <div className="coc-prod-head">
            <label style={{ margin: 0 }}>Artículos de la receta</label>
            <span className={`coc-st ${itemsSel.length > 0 ? 'coc-st-ok' : 'coc-st-muted'}`}>
              {itemsSel.length} {itemsSel.length === 1 ? 'seleccionado' : 'seleccionados'}
            </span>
          </div>
          <input
            className="input"
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="🔍 Buscar artículo por nombre o código…"
            style={{ marginBottom: '.45rem' }}
          />
          <div className="coc-prod-list" style={{ maxHeight: 240 }}>
            {filtrados.length === 0 ? (
              <div className="coc-m-empty">No hay artículos que coincidan con la búsqueda.</div>
            ) : (
              filtrados.map((p) => {
                const marcado = p.id in sel;
                return (
                  <div key={p.id} className={`coc-prod-row${marcado ? ' checked' : ''}`} style={{ gridTemplateColumns: '1fr' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '.65rem', cursor: 'pointer', margin: 0 }}>
                      <input type="checkbox" className="coc-prod-check" checked={marcado} onChange={() => toggleProducto(p)} />
                      <span style={{ minWidth: 0 }}>
                        <span className="coc-prod-title">
                          <span>{p.nombre}</span>
                          <span className="coc-st coc-st-muted mono">{p.sku}</span>
                        </span>
                        <span className="coc-prod-meta">
                          <span>{p.unidad ?? 'UND'}</span>
                          {p.categoria && <><span>·</span><span>{p.categoria}</span></>}
                        </span>
                      </span>
                    </label>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
