import { CargaModulo } from '@/shared/ui/CargaModulo';
import { descargarActivoPrivado } from '@/shared/lib/activosPrivados';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AREAS_OPERATIVAS,
  type AreaOperativa,
  type PreguntaFrecuente,
} from './manualTipos';
import { PREGUNTAS_FRECUENTES } from './preguntasFrecuentes';
import { GUIAS_PASO_A_PASO } from './guiasPasoAPaso';
import { DiagramasFlujos } from './DiagramasFlujos';
import './manual.css';

type VistaManual = 'preguntas_respuestas' | 'paso_a_paso' | 'diagramas_flujos' | 'libro_completo';

interface CapituloLibro {
  id: string;
  titulo: string;
}

interface HallazgoLibro {
  id: string;
  texto: string;
  donde: string;
}

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function ManualPage() {
  const [vista, setVista] = useState<VistaManual>('preguntas_respuestas');
  const [areaFiltro, setAreaFiltro] = useState<AreaOperativa>('TODAS');
  const [busqueda, setBusqueda] = useState('');

  const [qaAbiertaId, setQaAbiertaId] = useState<string | null>(PREGUNTAS_FRECUENTES[0]?.id ?? null);
  const [guiaAbiertaId, setGuiaAbiertaId] = useState<string | null>(GUIAS_PASO_A_PASO[0]?.id ?? null);

  const [libroHtml, setLibroHtml] = useState<string>('');
  const [libroCargando, setLibroCargando] = useState(false);
  const [capitulos, setCapitulos] = useState<CapituloLibro[]>([]);
  const [hallazgos, setHallazgos] = useState<HallazgoLibro[]>([]);
  const [scrollObjetivoId, setScrollObjetivoId] = useState<string | null>(null);

  const [manualHtmlUrl, setManualHtmlUrl] = useState(`${import.meta.env.BASE_URL}manual-sistema.html`);

  // Carga el libro oficial una sola vez para alimentar el buscador transversal y la pestaña 4.
  useEffect(() => {
    let vivo = true;
    let objUrl: string | null = null;
    setLibroCargando(true);
    descargarActivoPrivado('manual-sistema.html')
      .then((blob) => {
        if (!vivo || !blob) return '';
        objUrl = URL.createObjectURL(new Blob([blob], { type: 'text/html;charset=utf-8' }));
        setManualHtmlUrl(objUrl);
        return blob.text();
      })
      .then((html) => {
        if (!vivo || !html) return;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        doc.querySelectorAll('script').forEach((s) => s.remove());
        const secciones = Array.from(doc.querySelectorAll('section.modulo'));
        const caps: CapituloLibro[] = [];
        const itemsBusqueda: HallazgoLibro[] = [];

        secciones.forEach((sec, idx) => {
          const id = sec.id || `sec-manual-${idx + 1}`;
          sec.id = id;
          const h2 = sec.querySelector('h2');
          const titulo = h2?.textContent?.trim() || `Sección ${idx + 1}`;
          caps.push({ id, titulo });
          itemsBusqueda.push({ id, texto: titulo, donde: 'Capítulo del libro' });

          sec.querySelectorAll('h3').forEach((sub, sIdx) => {
            const subTxt = sub.textContent?.trim();
            if (!subTxt) return;
            const subId = sub.id || `${id}-sub-${sIdx + 1}`;
            sub.id = subId;
            itemsBusqueda.push({ id: subId, texto: `${subTxt} (${titulo})`, donde: 'Subsección' });
          });
        });

        const contenedor = doc.createElement('div');
        secciones.forEach((sec) => contenedor.appendChild(sec.cloneNode(true)));
        setLibroHtml(contenedor.innerHTML);
        setCapitulos(caps);
        setHallazgos(itemsBusqueda);
      })
      .catch(() => {
        /* Fallback limpio si está offline sin caché */
      })
      .finally(() => {
        if (vivo) setLibroCargando(false);
      });

    return () => {
      vivo = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, []);

  useEffect(() => {
    if (vista !== 'libro_completo' || !scrollObjetivoId) return;
    const t = window.setTimeout(() => {
      document.getElementById(scrollObjetivoId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setScrollObjetivoId(null);
    }, 60);
    return () => window.clearTimeout(t);
  }, [vista, scrollObjetivoId, libroHtml]);

  const termino = normalizar(busqueda.trim());

  const qaFiltradas = useMemo(() => {
    return PREGUNTAS_FRECUENTES.filter((q) => {
      if (areaFiltro !== 'TODAS' && q.area !== areaFiltro) return false;
      if (!termino) return true;
      const bolsa = normalizar(
        [q.pregunta, q.respuestaCorta, q.causaRaiz, q.accionSolucion, ...q.palabrasClave].join(' '),
      );
      return bolsa.includes(termino);
    });
  }, [areaFiltro, termino]);

  const guiasFiltradas = useMemo(() => {
    return GUIAS_PASO_A_PASO.filter((g) => {
      if (areaFiltro !== 'TODAS' && g.area !== areaFiltro) return false;
      if (!termino) return true;
      const bolsa = normalizar(
        [
          g.titulo,
          g.resumen,
          g.rolRequerido,
          g.rutaMenu,
          g.resultado,
          g.revertir,
          ...g.palabrasClave,
          ...g.pasos.map((p) => `${p.titulo} ${p.detalle}`),
        ].join(' '),
      );
      return bolsa.includes(termino);
    });
  }, [areaFiltro, termino]);

  const hallazgosLibroFiltrados = useMemo(() => {
    if (termino.length < 2) return [];
    return hallazgos.filter((h) => normalizar(h.texto).includes(termino)).slice(0, 8);
  }, [hallazgos, termino]);

  const conteosPorArea = useMemo(() => {
    const map = new Map<AreaOperativa, number>();
    const fuente = vista === 'paso_a_paso' ? GUIAS_PASO_A_PASO : PREGUNTAS_FRECUENTES;
    map.set('TODAS', fuente.length);
    for (const a of AREAS_OPERATIVAS) {
      if (a.id === 'TODAS') continue;
      map.set(
        a.id,
        fuente.filter((x) => x.area === a.id).length,
      );
    }
    return map;
  }, [vista]);

  const qaActiva = useMemo(
    () => qaFiltradas.find((q) => q.id === qaAbiertaId) ?? qaFiltradas[0] ?? null,
    [qaFiltradas, qaAbiertaId],
  );

  function irACapitulo(id: string) {
    setVista('libro_completo');
    setScrollObjetivoId(id);
  }

  return (
    <div className="mgg-manual-page">
      {/* Cabecera */}
      <div className="mgg-manual-hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: '.85rem' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              overflow: 'hidden',
              background: '#fff',
              flexShrink: 0,
              boxShadow: '0 4px 14px rgba(255, 138, 0, 0.25)',
            }}
          >
            <img src={`${import.meta.env.BASE_URL}image.jpeg`} alt="MGG" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <div>
            <div style={{ fontSize: '.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.1em', color: '#ffd07a' }}>
              Centro de Ayuda Operativa · Mineral Group Guayana, C.A.
            </div>
            <h1 style={{ margin: '.15rem 0 0', fontSize: '1.35rem' }}>Manual Interactivo del Sistema MGG</h1>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <a
            href={manualHtmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-sm btn-ghost"
            title="Abrir el manual oficial imprimible en nueva pestaña"
          >
            🖨 Libro HTML / Imprimir ↗
          </a>
        </div>
      </div>

      {/* Navegación por 4 pilares */}
      <div className="mgg-manual-tabs" role="tablist" aria-label="Vistas del Manual">
        <button
          type="button"
          role="tab"
          aria-selected={vista === 'preguntas_respuestas'}
          className={`mgg-manual-tab ${vista === 'preguntas_respuestas' ? 'active' : ''}`}
          onClick={() => setVista('preguntas_respuestas')}
        >
          <span>❓ Preguntas Frecuentes (Q&amp;A)</span>
          <span className="mgg-manual-pill-count">{PREGUNTAS_FRECUENTES.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={vista === 'paso_a_paso'}
          className={`mgg-manual-tab ${vista === 'paso_a_paso' ? 'active' : ''}`}
          onClick={() => setVista('paso_a_paso')}
        >
          <span>📋 Guías Paso a Paso</span>
          <span className="mgg-manual-pill-count">{GUIAS_PASO_A_PASO.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={vista === 'diagramas_flujos'}
          className={`mgg-manual-tab ${vista === 'diagramas_flujos' ? 'active' : ''}`}
          onClick={() => setVista('diagramas_flujos')}
        >
          <span>🗺️ Diagramas Visuales</span>
          <span className="mgg-manual-pill-count">Visual</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={vista === 'libro_completo'}
          className={`mgg-manual-tab ${vista === 'libro_completo' ? 'active' : ''}`}
          onClick={() => setVista('libro_completo')}
        >
          <span>📘 Manual Completo (Libro Oficial)</span>
        </button>
      </div>

      {/* Buscador global y filtros */}
      {vista !== 'diagramas_flujos' && (
        <>
          <div className="mgg-manual-search-box">
            <label htmlFor="mgg-manual-buscador" style={{ display: 'block', fontSize: '.78rem', fontWeight: 600, marginBottom: '.3rem', color: 'var(--text-muted)' }}>
              Buscar por duda, pantalla o palabra clave
            </label>
            <input
              id="mgg-manual-buscador"
              type="search"
              className="input"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Ej.: «ISAE», «reintegro», «casiterita», «WhatsApp», «Delivery», «tasa BCV»..."
            />

            {vista !== 'libro_completo' && hallazgosLibroFiltrados.length > 0 && (
              <div className="mgg-manual-search-dropdown">
                <div style={{ padding: '.3rem .55rem', fontSize: '.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                  Coincidencias en el Libro Oficial:
                </div>
                {hallazgosLibroFiltrados.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => irACapitulo(h.id)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '.5rem',
                      padding: '.45rem .6rem',
                      border: 'none',
                      borderBottom: '1px solid var(--border)',
                      background: 'transparent',
                      color: 'var(--text)',
                      textAlign: 'left',
                      cursor: 'pointer',
                      fontSize: '.8rem',
                    }}
                  >
                    <span>{h.texto}</span>
                    <span className="muted" style={{ fontSize: '.72rem', flexShrink: 0 }}>{h.donde} ›</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {vista !== 'libro_completo' && (
            <div className="mgg-manual-areas">
              {AREAS_OPERATIVAS.map((a) => {
                const cant = conteosPorArea.get(a.id) ?? 0;
                const activa = areaFiltro === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`mgg-area-btn ${activa ? 'active' : ''}`}
                    onClick={() => setAreaFiltro(a.id)}
                    title={a.descripcion}
                  >
                    <span>{a.label}</span>
                    <span className="mgg-area-count">{cant}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* =================================================================== */}
      {/* PILAR 1: PREGUNTAS FRECUENTES (Q&A)                                 */}
      {/* =================================================================== */}
      {vista === 'preguntas_respuestas' && (
        qaFiltradas.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
            <div style={{ fontSize: '2rem', marginBottom: '.5rem' }}>🔍</div>
            <strong>No encontramos respuestas para «{busqueda}»</strong>
            <p className="muted" style={{ marginTop: '.35rem' }}>
              Prueba con términos más cortos como «ISAE», «IVA», «copia», «tasa» o cambia el filtro de área.
            </p>
          </div>
        ) : (
          <>
            {/* Móvil (< 980px): acordeón */}
            <div className="mgg-qa-mobile">
              {qaFiltradas.map((qa) => {
                const abierta = qaAbiertaId === qa.id;
                const areaLbl = AREAS_OPERATIVAS.find((a) => a.id === qa.area)?.label;
                return (
                  <div key={qa.id} className="card" style={{ padding: 0, overflow: 'hidden', borderColor: abierta ? '#ff8a00' : undefined }}>
                    <button
                      type="button"
                      onClick={() => setQaAbiertaId(abierta ? null : qa.id)}
                      style={{
                        width: '100%',
                        padding: '.85rem 1rem',
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--text)',
                        textAlign: 'left',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '.75rem',
                        cursor: 'pointer',
                      }}
                    >
                      <div>
                        <span style={{ fontSize: '.68rem', fontWeight: 700, color: '#ffa733', textTransform: 'uppercase', display: 'block', marginBottom: '.2rem' }}>
                          {areaLbl}
                        </span>
                        <strong style={{ fontSize: '.9rem' }}>{qa.pregunta}</strong>
                      </div>
                      <span style={{ color: '#ff8a00', fontWeight: 700 }}>{abierta ? '▲' : '▼'}</span>
                    </button>
                    {abierta && (
                      <div style={{ padding: '0 1rem 1rem', borderTop: '1px solid var(--border)' }}>
                        <DetalleQa qa={qa} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Escritorio: Maestro-Detalle */}
            <div className="mgg-qa-grid">
              <div className="mgg-qa-list-panel">
                <div style={{ padding: '.6rem .9rem', borderBottom: '1px solid var(--border)', background: 'rgba(255,255,255,0.03)', display: 'flex', justifyContent: 'space-between', fontSize: '.76rem' }}>
                  <strong>Preguntas ({qaFiltradas.length})</strong>
                  <span className="muted">Elige una consulta</span>
                </div>
                <div className="mgg-qa-list-scroll">
                  {qaFiltradas.map((qa) => {
                    const seleccionada = qaActiva?.id === qa.id;
                    const areaLbl = AREAS_OPERATIVAS.find((a) => a.id === qa.area)?.label;
                    return (
                      <button
                        key={qa.id}
                        type="button"
                        className={`mgg-qa-item-btn ${seleccionada ? 'active' : ''}`}
                        onClick={() => setQaAbiertaId(qa.id)}
                      >
                        <span style={{ fontSize: '.68rem', fontWeight: 700, color: '#ffa733', textTransform: 'uppercase' }}>
                          {areaLbl}
                        </span>
                        <span style={{ fontSize: '.85rem', fontWeight: seleccionada ? 700 : 500, lineHeight: 1.35 }}>
                          {qa.pregunta}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {qaActiva && (
                <div className="mgg-qa-detail-panel">
                  <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: '.75rem', marginBottom: '1rem' }}>
                    <span style={{ fontSize: '.72rem', fontWeight: 700, color: '#ffa733', textTransform: 'uppercase' }}>
                      {AREAS_OPERATIVAS.find((a) => a.id === qaActiva.area)?.label}
                    </span>
                    <h2 style={{ margin: '.3rem 0 0', fontSize: '1.15rem', lineHeight: 1.35 }}>
                      {qaActiva.pregunta}
                    </h2>
                  </div>
                  <DetalleQa qa={qaActiva} />
                </div>
              )}
            </div>
          </>
        )
      )}

      {/* =================================================================== */}
      {/* PILAR 2: GUÍAS PASO A PASO                                          */}
      {/* =================================================================== */}
      {vista === 'paso_a_paso' && (
        <div style={{ display: 'grid', gap: '.85rem', maxWidth: '920px' }}>
          {guiasFiltradas.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
              <strong>No se encontraron guías para esa búsqueda</strong>
              <p className="muted" style={{ marginTop: '.35rem' }}>
                Prueba con otra palabra clave o selecciona «Todo el sistema».
              </p>
            </div>
          ) : (
            guiasFiltradas.map((guia) => {
              const abierta = guiaAbiertaId === guia.id;
              const areaLbl = AREAS_OPERATIVAS.find((a) => a.id === guia.area)?.label;
              return (
                <div key={guia.id} className="card" style={{ padding: 0, overflow: 'hidden', borderColor: abierta ? '#ff8a00' : undefined }}>
                  <button
                    type="button"
                    onClick={() => setGuiaAbiertaId(abierta ? null : guia.id)}
                    style={{
                      width: '100%',
                      padding: '1rem 1.2rem',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text)',
                      textAlign: 'left',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '1rem',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <span style={{ fontSize: '.7rem', fontWeight: 700, color: '#ffa733', textTransform: 'uppercase', display: 'block', marginBottom: '.25rem' }}>
                        {areaLbl}
                      </span>
                      <h3 style={{ margin: 0, fontSize: '1.02rem' }}>{guia.titulo}</h3>
                      <p className="muted" style={{ margin: '.3rem 0 0', fontSize: '.84rem' }}>{guia.resumen}</p>
                    </div>
                    <span className="btn btn-sm btn-ghost" style={{ flexShrink: 0 }}>
                      {abierta ? 'Ocultar ▲' : 'Ver pasos ▼'}
                    </span>
                  </button>

                  {abierta && (
                    <div style={{ padding: '1rem 1.2rem 1.25rem', borderTop: '1px solid var(--border)', display: 'grid', gap: '.9rem', background: 'rgba(7,8,11,0.35)' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '.6rem', fontSize: '.8rem' }}>
                        <div style={{ padding: '.6rem .8rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)' }}>
                          <span className="muted">¿Quién lo realiza?: </span>
                          <strong>{guia.rolRequerido}</strong>
                        </div>
                        <div style={{ padding: '.6rem .8rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)' }}>
                          <span className="muted">Ruta en el menú: </span>
                          <code style={{ color: '#ffd07a', fontSize: '.76rem' }}>{guia.rutaMenu}</code>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gap: '.55rem' }}>
                        <div style={{ fontSize: '.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                          Pasos a seguir
                        </div>
                        {guia.pasos.map((p) => (
                          <div
                            key={p.numero}
                            style={{
                              display: 'flex',
                              gap: '.75rem',
                              alignItems: 'flex-start',
                              padding: '.75rem .9rem',
                              borderRadius: '10px',
                              border: '1px solid var(--border)',
                              background: 'rgba(255,255,255,0.025)',
                            }}
                          >
                            <span
                              style={{
                                width: '24px',
                                height: '24px',
                                borderRadius: '999px',
                                background: '#ff8a00',
                                color: '#0b0d11',
                                fontWeight: 800,
                                fontSize: '.76rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {p.numero}
                            </span>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem', marginBottom: '.2rem' }}>
                                <strong style={{ fontSize: '.88rem' }}>{p.titulo}</strong>
                                {p.boton && (
                                  <span style={{ fontSize: '.72rem', fontFamily: 'ui-monospace, monospace', padding: '.1rem .45rem', borderRadius: '5px', background: 'rgba(255,138,0,0.16)', border: '1px solid rgba(255,138,0,0.4)', color: '#ffd07a' }}>
                                    Pulsa «{p.boton}»
                                  </span>
                                )}
                              </div>
                              <p className="muted" style={{ margin: 0, fontSize: '.82rem', lineHeight: 1.5 }}>{p.detalle}</p>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div style={{ padding: '.75rem .9rem', borderRadius: '10px', border: '1px solid rgba(41,192,129,0.4)', background: 'rgba(41,192,129,0.08)', fontSize: '.82rem' }}>
                        <strong style={{ color: '#29c081' }}>✓ Resultado esperado: </strong>
                        <span>{guia.resultado}</span>
                      </div>

                      <div style={{ padding: '.75rem .9rem', borderRadius: '10px', border: '1px solid rgba(245,177,51,0.4)', background: 'rgba(245,177,51,0.08)', fontSize: '.82rem' }}>
                        <strong style={{ color: '#ffd54a' }}>↺ Si te equivocaste o debes revertir: </strong>
                        <span>{guia.revertir}</span>
                      </div>

                      {guia.rutaDirecta && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <Link to={guia.rutaDirecta} className="btn btn-sm btn-primary">
                            Abrir módulo correspondiente ↗
                          </Link>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* PILAR 3: DIAGRAMAS VISUALES DE FLUJOS                               */}
      {/* =================================================================== */}
      {vista === 'diagramas_flujos' && <DiagramasFlujos />}

      {/* =================================================================== */}
      {/* PILAR 4: MANUAL COMPLETO (LIBRO OFICIAL HTML)                       */}
      {/* =================================================================== */}
      {vista === 'libro_completo' && (
        libroCargando ? (
          <CargaModulo tipo="tarjetas" etiqueta={"Cargando capítulos del Manual Oficial…"} />
        ) : !libroHtml ? (
          <div className="card">
            <p className="muted">No se pudo cargar la vista integrada del libro oficial.</p>
            <a href={manualHtmlUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-primary">
              Abrir libro HTML en nueva pestaña ↗
            </a>
          </div>
        ) : (
          <div className="mgg-libro-layout">
            <div className="mgg-manual-libro" dangerouslySetInnerHTML={{ __html: libroHtml }} />

            <aside className="mgg-libro-rail" aria-label="Capítulos del manual">
              <div style={{ fontSize: '.72rem', fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '.55rem' }}>
                Capítulos ({capitulos.length})
              </div>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '.25rem' }}>
                {capitulos.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => document.getElementById(c.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--text-muted)',
                        fontSize: '.78rem',
                        padding: '.26rem .35rem',
                        borderRadius: '6px',
                        cursor: 'pointer',
                      }}
                    >
                      {c.titulo}
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        )
      )}
    </div>
  );
}

function DetalleQa({ qa }: { qa: PreguntaFrecuente }) {
  const lineas = qa.accionSolucion.split('\n');
  return (
    <div style={{ display: 'grid', gap: '.9rem', paddingTop: '.25rem' }}>
      <div style={{ padding: '.8rem 1rem', borderRadius: '10px', border: '1px solid var(--border)', borderLeft: '4px solid #ff8a00', background: 'rgba(255,138,0,0.08)', fontSize: '.86rem', lineHeight: 1.5 }}>
        <strong style={{ color: '#ffd07a', display: 'block', marginBottom: '.2rem' }}>💡 Respuesta rápida</strong>
        <span>{qa.respuestaCorta}</span>
      </div>

      <div style={{ padding: '.8rem 1rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)', fontSize: '.84rem', lineHeight: 1.55 }}>
        <strong style={{ fontSize: '.74rem', textTransform: 'uppercase', color: '#4aa8ff', display: 'block', marginBottom: '.25rem' }}>
          ℹ Causa o regla del sistema
        </strong>
        <span className="muted">{qa.causaRaiz}</span>
      </div>

      <div style={{ padding: '.85rem 1rem', borderRadius: '10px', border: '1px solid rgba(255,138,0,0.32)', background: 'rgba(255,255,255,0.02)', display: 'grid', gap: '.5rem' }}>
        <strong style={{ fontSize: '.74rem', textTransform: 'uppercase', color: '#29c081' }}>
          ✓ Pasos exactos para resolverlo
        </strong>
        {lineas.map((line, i) => {
          const m = line.match(/^(\d+)\.\s*(.*)$/);
          if (m) {
            return (
              <div key={i} style={{ display: 'flex', gap: '.65rem', alignItems: 'flex-start', fontSize: '.84rem', lineHeight: 1.48 }}>
                <span style={{ width: '21px', height: '21px', borderRadius: '999px', background: '#ff8a00', color: '#0b0d11', fontWeight: 800, fontSize: '.72rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '1px' }}>
                  {m[1]}
                </span>
                <span>{m[2]}</span>
              </div>
            );
          }
          return line.trim() ? <p key={i} className="muted" style={{ margin: 0, fontSize: '.83rem' }}>{line}</p> : null;
        })}
      </div>

      {qa.rutaRecomendada && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Link to={qa.rutaRecomendada} className="btn btn-sm btn-primary">
            {qa.textoRuta || 'Ir a la pantalla'} ↗
          </Link>
        </div>
      )}
    </div>
  );
}
