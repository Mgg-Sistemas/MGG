import { useEffect, useMemo, useRef, useState } from 'react';
import { diagramaPng, imagenEsquema } from './esquemaImagen';
import { supabase } from '@/shared/lib/supabase';
import { mensajeError } from '@/shared/lib/errores';
import { EMPRESA_NOMBRE } from '@/shared/lib/empresa';

interface Columna {
  nombre: string;
  tipo: string;
  nullable: boolean;
  predeterminado: string | null;
  identidad: string;
  generada: string;
  comentario: string | null;
}

interface Relacion {
  esquema: string;
  nombre: string;
  clase: string;
  comentario: string | null;
  rls: boolean;
  rls_forzada: boolean;
  vista: string | null;
  columnas: Columna[];
  restricciones: { nombre: string; tipo: string; definicion: string; destino: string | null; columnas?: string[] }[];
  indices: string[];
  triggers: string[];
  politicas: { nombre: string; modo: string; roles: string[]; operacion: string; using: string | null; check: string | null }[];
  permisos: string[];
}

const clave = (t: Relacion) => t.esquema + '.' + t.nombre;
const clases: Record<string, string> = { r: 'Tabla', p: 'Tabla particionada', v: 'Vista', m: 'Vista materializada', f: 'Tabla externa' };
const atributos = (c: Columna) => [c.identidad ? 'Identidad' : '', c.generada ? 'Generada' : ''].filter(Boolean).join(', ');
const politica = (p: Relacion['politicas'][number]) =>
  [p.nombre, p.operacion, p.modo, p.roles.join(', '), p.using && 'USING (' + p.using + ')', p.check && 'WITH CHECK (' + p.check + ')'].filter(Boolean).join(' · ');

function detalles(t: Relacion): [string, string[]][] {
  return [
    ['Restricciones y claves', t.restricciones.map((r) => r.nombre + ' · ' + r.definicion)],
    ['Índices', t.indices],
    ['Triggers', t.triggers],
    ['Políticas RLS', t.politicas.map(politica)],
    ['Permisos de la relación', t.permisos],
    ['Definición SQL de la vista', t.vista ? [t.vista] : []],
  ];
}

function mermaid(tablas: Relacion[]): string {
  const ids = new Map(tablas.map((t, i) => [clave(t), 't' + i]));
  const lineas = ['flowchart LR'];
  const etiqueta = (s: string) => s.replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c] ?? c).replace(/[\r\n]/g, ' ');
  for (const t of tablas) lineas.push('  ' + ids.get(clave(t)) + '["' + etiqueta(clave(t)) + '"]');
  for (const t of tablas) {
    for (const r of t.restricciones) {
      if (r.destino && ids.has(r.destino)) lineas.push('  ' + ids.get(clave(t)) + ' --> ' + ids.get(r.destino));
    }
  }
  return lineas.join('\n') + '\n';
}

function diccionario(tablas: Relacion[]): string {
  const celda = (v: string) => v.replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
  const partes = ['# Esquema de ' + EMPRESA_NOMBRE, '', 'Relaciones definidas por claves foráneas en PostgreSQL.', ''];
  for (const t of tablas) {
    partes.push('## ' + clave(t), '', clases[t.clase], '', 'RLS ' + (t.rls ? (t.rls_forzada ? 'activa y forzada' : 'activa') : 'desactivada'), '');
    if (t.comentario) partes.push(t.comentario, '');
    partes.push('| Columna | Tipo | Admite NULL | Expresión o valor por defecto | Atributos | Comentario |', '| --- | --- | --- | --- | --- | --- |');
    for (const c of t.columnas) partes.push('| ' + [c.nombre, c.tipo, c.nullable ? 'Sí' : 'No', c.predeterminado ?? '—', atributos(c), c.comentario ?? ''].map(celda).join(' | ') + ' |');
    for (const [titulo, items] of detalles(t)) {
      if (items.length) partes.push('', '### ' + titulo, '', ...items.map((d) => '- ' + d.replace(/\r?\n/g, '\n  ')));
    }
    partes.push('');
  }
  return partes.join('\n');
}

function descargar(archivo: string | Blob, extension: string) {
  const tipo = extension === 'svg' ? 'image/svg+xml' : 'text/plain';
  const url = URL.createObjectURL(typeof archivo === 'string' ? new Blob([archivo], { type: tipo + ';charset=utf-8' }) : archivo);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = EMPRESA_NOMBRE.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '') + '-esquema.' + extension;
  enlace.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function crearImagen(tablas: Relacion[], foco?: string) {
  return imagenEsquema(tablas.map((t) => ({
    id: clave(t),
    columnas: t.columnas.map((c) => ({
      nombre: c.nombre,
      tipo: c.tipo,
      clave: (['p', 'f'] as const).filter((tipo) => t.restricciones.some((r) => r.tipo === tipo && r.columnas?.includes(c.nombre)))
        .map((tipo) => tipo === 'p' ? 'PK' : 'FK').join('/'),
    })),
    referencias: t.restricciones.flatMap((r) => r.destino ? [{ destino: r.destino, nombre: r.definicion }] : []),
  })), EMPRESA_NOMBRE, foco);
}

export function EsquemaRespaldo() {
  const [tablas, setTablas] = useState<Relacion[] | null>(null);
  const menuDescargas = useRef<HTMLDetailsElement>(null);
  const [errorDescarga, setErrorDescarga] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [seleccion, setSeleccion] = useState('');
  const [alcance, setAlcance] = useState<'todas' | 'seleccionadas'>('todas');
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set());
  const [verDiagrama, setVerDiagrama] = useState(false);
  const [zoom, setZoom] = useState(20);
  const [imagenPreview, setImagenPreview] = useState<{ url: string; ancho: number } | null>(null);

  const tablasExportar = useMemo(() => alcance === 'todas' ? (tablas ?? []) :
    (tablas ?? []).filter((t) => marcadas.has(clave(t))), [alcance, marcadas, tablas]);

  useEffect(() => {
    if (!abierto || !verDiagrama || !tablasExportar.length) {
      setImagenPreview(null);
      return;
    }
    const { svg, ancho } = crearImagen(tablasExportar);
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    setImagenPreview({ url, ancho });
    return () => URL.revokeObjectURL(url);
  }, [abierto, verDiagrama, tablasExportar]);

  function ejecutarDescarga(accion: () => void | Promise<void>) {
    if (menuDescargas.current) menuDescargas.current.open = false;
    setErrorDescarga('');
    void Promise.resolve().then(accion).catch((e) => setErrorDescarga(mensajeError(e, 'No se pudo descargar el archivo.')));
  }


  async function cargar() {
    setAbierto(true);
    setCargando(true);
    setError('');
    try {
      const { data, error: fallo } = await supabase.rpc('catalogo_esquema_respaldo');
      if (fallo) throw fallo;
      const filas = (data as Relacion[] | null) ?? [];
      setTablas(filas);
      setMarcadas((prev) => new Set(filas.map(clave).filter((id) => prev.has(id))));
      const primera = filas.find((t) => t.esquema === 'public') ?? filas[0];
      setSeleccion((prev) => filas.some((t) => clave(t) === prev) ? prev : (primera ? clave(primera) : ''));
    } catch (e) {
      setTablas(null);
      setError(mensajeError(e, 'No se pudo consultar el esquema.'));
    } finally {
      setCargando(false);
    }
  }

  const actual = tablas?.find((t) => clave(t) === seleccion);
  const q = busqueda.trim().toLowerCase();
  const visibles = tablas?.filter((t) => clave(t).toLowerCase().includes(q) || t.columnas.some((c) => c.nombre.toLowerCase().includes(q))) ?? [];
  function marcarVisibles(incluir: boolean) {
    setMarcadas((prev) => {
      const nuevas = new Set(prev);
      for (const t of visibles) {
        if (incluir) nuevas.add(clave(t));
        else nuevas.delete(clave(t));
      }
      return nuevas;
    });
  }

  function marcar(id: string, incluir: boolean) {
    setMarcadas((prev) => {
      const nuevas = new Set(prev);
      if (incluir) nuevas.add(id);
      else nuevas.delete(id);
      return nuevas;
    });
  }

  const salidas = actual?.restricciones.filter((r) => r.destino) ?? [];
  const entradas = actual ? tablas?.flatMap((t) => t.restricciones.filter((r) => r.destino === seleccion && clave(t) !== seleccion).map((r) => ({ tabla: clave(t), ...r }))) ?? [] : [];
  function navegar(id: string) { setBusqueda(''); setSeleccion(id); }

  return (
    <section className="respaldo-card esquema-respaldo" aria-label="Esquema y relaciones">
      <div className="respaldo-card-title">Esquema y relaciones de la base de datos</div>
      <p className="muted">Consulta las columnas, claves foráneas y políticas de la base activa. Descarga la referencia para reconstruir el esquema.</p>
      <div className="esquema-acciones">
        <button type="button" className="btn btn-primary" disabled={cargando} onClick={() => abierto ? setAbierto(false) : void cargar()}>
          {cargando ? 'Consultando…' : abierto ? 'Cerrar vista previa' : 'Ver vista previa'}
        </button>
        {abierto && tablas && <>
          <button type="button" className="btn btn-ghost" onClick={() => void cargar()} disabled={cargando}>Actualizar</button>
          <details ref={menuDescargas} className="esquema-descargas"
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.stopPropagation();
              e.currentTarget.open = false;
              e.currentTarget.querySelector('summary')?.focus();
            }}>
            <summary className="btn btn-ghost">📥 Descargables <span aria-hidden="true">▾</span></summary>
            <div className="esquema-descargas-lista">
              <small className="muted">{alcance === 'todas' ? 'Todas las tablas y vistas' : 'Tablas y vistas marcadas'} · {tablasExportar.length}</small>
              <button type="button" disabled={cargando || !tablasExportar.length} onClick={() => ejecutarDescarga(() => descargar(crearImagen(tablasExportar).svg, 'svg'))}>🖼️ Imagen del diagrama (.svg)</button>
              <button type="button" disabled={cargando || !actual} onClick={() => ejecutarDescarga(async () => descargar(await diagramaPng(crearImagen(tablas, seleccion)), 'png'))}>🖼️ Imagen de la tabla y sus relaciones (.png)</button>
              <button type="button" disabled={cargando || !tablasExportar.length} onClick={() => ejecutarDescarga(() => descargar(mermaid(tablasExportar), 'mmd'))}>📐 Diagrama editable (.mmd)</button>
              <button type="button" disabled={cargando || !tablasExportar.length} onClick={() => ejecutarDescarga(() => descargar(diccionario(tablasExportar), 'md'))}>📄 Diccionario de datos (.md)</button>
            </div>
          </details>
        </>}
      </div>
      {abierto && errorDescarga && <p role="alert">{errorDescarga}</p>}
      {abierto && error && <p role="alert">{error} <button type="button" className="btn btn-ghost" onClick={() => void cargar()}>Reintentar</button></p>}
      {abierto && tablas && <>
        <label className="form-row">Buscar tabla, vista o columna
          <input className="input" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </label>
        <label className="form-row">Tablas y vistas ({visibles.length} de {tablas.length})
          <select className="select" value={visibles.some((t) => clave(t) === seleccion) ? seleccion : ''} onChange={(e) => setSeleccion(e.target.value)}>
            <option value="" disabled>{visibles.length ? 'Selecciona una relación' : 'Sin resultados'}</option>
            {visibles.map((t) => <option key={clave(t)} value={clave(t)}>{clave(t)} · {clases[t.clase]}</option>)}
          </select>
        </label>
        {actual && <div>
          <div className="esquema-diagrama" aria-label={'Relaciones de ' + seleccion}>
            <div><strong>Referenciada por</strong>
              {entradas.length ? entradas.map((r) => <button type="button" className="btn btn-ghost" key={r.tabla + r.nombre} onClick={() => navegar(r.tabla)} title={r.definicion}>{r.tabla} →</button>) : <small>Sin referencias entrantes</small>}
            </div>
            <div className="esquema-nodo"><strong>{seleccion}</strong><small>{clases[actual.clase]}</small></div>
            <div><strong>Referencia a</strong>
              {salidas.length ? salidas.map((r) => <button type="button" className="btn btn-ghost" disabled={!tablas.some((t) => clave(t) === r.destino)} key={r.nombre} onClick={() => navegar(r.destino ?? '')} title={r.definicion}>→ {r.destino}</button>) : <small>Sin claves foráneas</small>}
            </div>
          </div>
          <p className="muted">RLS {actual.rls ? (actual.rls_forzada ? 'activa y forzada' : 'activa') : 'desactivada'} · {actual.columnas.length} columnas</p>
          {actual.comentario && <p>{actual.comentario}</p>}
          <div className="esquema-tabla"><table>
            <thead><tr><th>Columna</th><th>Tipo</th><th>Admite NULL</th><th>Expresión o valor por defecto</th><th>Atributos</th><th>Comentario</th></tr></thead>
            <tbody>{actual.columnas.map((c) => <tr key={c.nombre}><th scope="row">{c.nombre}</th><td>{c.tipo}</td><td>{c.nullable ? 'Sí' : 'No'}</td><td>{c.predeterminado ?? '—'}</td><td>{atributos(c) || '—'}</td><td>{c.comentario ?? '—'}</td></tr>)}</tbody>
          </table></div>
          {detalles(actual).filter(([, items]) => items.length > 0).map(([titulo, items]) => <details key={titulo}><summary>{titulo} ({items.length})</summary><ul>{items.map((d) => <li key={d}><code>{d}</code></li>)}</ul></details>)}
        </div>}
        <section className="esquema-global">
          <h3>Diagrama general de relaciones</h3>
          <fieldset>
            <legend>Qué incluir en el diagrama y en las descargas</legend>
            <label><input type="radio" name="alcance-esquema" checked={alcance === 'todas'} onChange={() => setAlcance('todas')} /> Todas las tablas y vistas ({tablas.length})</label>
            <label><input type="radio" name="alcance-esquema" checked={alcance === 'seleccionadas'} onChange={() => setAlcance('seleccionadas')} /> Solo las marcadas ({marcadas.size})</label>
          </fieldset>
          {alcance === 'seleccionadas' && <>
            <label className="form-row">Filtrar tablas y vistas para marcar
              <input className="input" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            </label>
            <div className="esquema-acciones">
              <button type="button" className="btn btn-ghost" disabled={!visibles.length} onClick={() => marcarVisibles(true)}>Marcar resultados ({visibles.length})</button>
              <button type="button" className="btn btn-ghost" disabled={!marcadas.size} onClick={() => setMarcadas(new Set())}>Quitar todas las marcas</button>
            </div>
            <div className="esquema-checks">
              {visibles.map((t) => <label key={clave(t)}><input type="checkbox" checked={marcadas.has(clave(t))} onChange={(e) => marcar(clave(t), e.target.checked)} /> {clave(t)}</label>)}
              {!visibles.length && <p className="muted">Sin coincidencias.</p>}
            </div>
          </>}
          <div className="esquema-acciones">
            <button type="button" className="btn btn-ghost" disabled={!tablasExportar.length} onClick={() => setVerDiagrama((v) => !v)}>{verDiagrama ? 'Ocultar diagrama' : 'Mostrar diagrama'}</button>
            <button type="button" className="btn btn-primary" disabled={!tablasExportar.length} onClick={() => ejecutarDescarga(() => descargar(crearImagen(tablasExportar).svg, 'svg'))}>↓ Descargar imagen (.svg)</button>
            {verDiagrama && imagenPreview && <label className="esquema-zoom">Zoom {zoom}% <input type="range" min={10} max={100} step={5} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>}
          </div>
          {verDiagrama && imagenPreview && <div className="esquema-lienzo" tabIndex={0} aria-label="Diagrama desplazable">
            <img src={imagenPreview.url} alt="Diagrama con las columnas y relaciones de las tablas incluidas" style={{ width: Math.ceil(imagenPreview.ancho * zoom / 100) }} />
          </div>}
        </section>
      </>}
    </section>
  );
}
