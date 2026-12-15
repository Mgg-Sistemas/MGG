/* ============================================================
   MGG · Documentación · Perfil Corporativo Ejecutivo
   Permite visualizar y descargar (PNG o PDF) todo el perfil o
   aspectos puntuales por sección (Quiénes somos, Qué hacemos,
   Misión, Visión, Valores, Procesos/Acopio, Trayectoria).
   Sin información de contacto del scraping.
   ============================================================ */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  EMPRESA_DOMICILIO,
  EMPRESA_NOMBRE,
  EMPRESA_RIF,
} from '@/shared/lib/empresa';
import { loadLogoDataUrl } from '@/shared/lib/pdfLogo';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import {
  INDICADORES_TRAYECTORIA,
  PASOS_OPERATIVOS,
  PILARES_CORPORATIVOS,
  SECCIONES_PERFIL_META,
  exportarElementoImagen,
  exportarPerfilCorporativoPdf,
  generarPreviewElementoImagen,
  type SeccionPerfilId,
} from './perfilCorporativoExport';

type TemaFicha = 'claro' | 'oscuro';

const TODAS_LAS_SECCIONES: SeccionPerfilId[] = SECCIONES_PERFIL_META.map((s) => s.id);

export function PerfilCorporativoPanel() {
  const fichaRef = useRef<HTMLDivElement | null>(null);
  const seccionRefs = useRef<Partial<Record<SeccionPerfilId, HTMLElement | null>>>({});

  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [tema, setTema] = useState<TemaFicha>('claro');
  const [seleccionadas, setSeleccionadas] = useState<SeccionPerfilId[]>(TODAS_LAS_SECCIONES);
  const [exportando, setExportando] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewNombre, setPreviewNombre] = useState<string>('Perfil_Corporativo_MGG');

  useEffect(() => {
    let vivo = true;
    loadLogoDataUrl()
      .then((url) => { if (vivo) setLogoUrl(url); })
      .catch(() => { /* sin logo embebido */ });
    return () => { vivo = false; };
  }, []);

  const esClaro = tema === 'claro';
  const fondoHex = esClaro ? '#ffffff' : '#0b1220';

  const c = esClaro
    ? {
        paper: '#ffffff',
        surface: '#f8fafc',
        highlight: '#fffbeb',
        text: '#0f172a',
        muted: '#475569',
        border: '#e2e8f0',
        accent: '#b45309',
        accentBar: '#d97706',
        highlightBorder: '#fcd34d',
        badgeBg: '#fef3c7',
      }
    : {
        paper: '#0b1220',
        surface: '#111827',
        highlight: 'rgba(245, 158, 11, 0.08)',
        text: '#f8fafc',
        muted: '#94a3b8',
        border: 'rgba(148, 163, 184, 0.22)',
        accent: '#fbbf24',
        accentBar: '#f59e0b',
        highlightBorder: 'rgba(245, 158, 11, 0.4)',
        badgeBg: 'rgba(245, 158, 11, 0.16)',
      };

  const fechaStr = new Date().toISOString().slice(0, 10);
  const baseArchivo = `Perfil_Corporativo_MGG_${fechaStr}`;

  const setSeccionRef = (id: SeccionPerfilId) => (el: HTMLElement | null) => {
    seccionRefs.current[id] = el;
  };

  const toggleSeccion = (id: SeccionPerfilId) => {
    setSeleccionadas((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) {
          toast('Debe quedar al menos una sección seleccionada.', 'error');
          return prev;
        }
        return prev.filter((x) => x !== id);
      }
      return TODAS_LAS_SECCIONES.filter((x) => x === id || prev.includes(x));
    });
  };

  const seccionesActivas = useMemo(
    () => TODAS_LAS_SECCIONES.filter((id) => seleccionadas.includes(id)),
    [seleccionadas],
  );

  const estaActiva = (id: SeccionPerfilId) => seleccionadas.includes(id);

  const ejecutar = async (clave: string, fn: () => Promise<void>) => {
    setExportando(clave);
    try {
      await fn();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar la exportación', 'error');
    } finally {
      setExportando(null);
    }
  };

  const descargarSeccionPng = (id: SeccionPerfilId, tituloSlug: string) => {
    const el = seccionRefs.current[id];
    if (!el) return;
    void ejecutar(`png-${id}`, () =>
      exportarElementoImagen(el, fondoHex, `MGG_${tituloSlug}_${fechaStr}.png`, 680),
    );
  };

  const descargarSeccionPdf = (id: SeccionPerfilId, titulo: string, tituloSlug: string) => {
    void ejecutar(`pdf-${id}`, () =>
      exportarPerfilCorporativoPdf([id], `MGG_${tituloSlug}_${fechaStr}.pdf`, titulo.toUpperCase()),
    );
  };

  const renderCabeceraSeccion = (
    id: SeccionPerfilId,
    titulo: string,
    slug: string,
    etiqueta?: string,
  ): ReactNode => (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: '.75rem',
        marginBottom: '.65rem',
        flexWrap: 'wrap',
      }}
    >
      <div>
        {etiqueta && (
          <div
            style={{
              fontSize: '.68rem',
              fontWeight: 700,
              letterSpacing: '.09em',
              textTransform: 'uppercase',
              color: c.accent,
              marginBottom: '.15rem',
            }}
          >
            {etiqueta}
          </div>
        )}
        <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: c.text }}>
          {titulo}
        </h3>
      </div>

      <div
        data-export-ignore="true"
        style={{ display: 'flex', gap: '.3rem', flexShrink: 0 }}
      >
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          style={{ padding: '.2rem .5rem', fontSize: '.74rem' }}
          disabled={exportando !== null}
          onClick={() => descargarSeccionPng(id, slug)}
          title={`Descargar solo "${titulo}" en PNG`}
        >
          {exportando === `png-${id}` ? '⏳' : '🖼 PNG'}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          style={{ padding: '.2rem .5rem', fontSize: '.74rem' }}
          disabled={exportando !== null}
          onClick={() => descargarSeccionPdf(id, titulo, slug)}
          title={`Descargar solo "${titulo}" en PDF`}
        >
          {exportando === `pdf-${id}` ? '⏳' : '📄 PDF'}
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Panel de configuración, filtro de secciones y exportación global */}
      <div className="card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
            <span className="muted" style={{ fontSize: '.84rem', fontWeight: 600 }}>Presentación:</span>
            <div className="view-toggle" role="group" aria-label="Tema del documento" style={{ margin: 0 }}>
              <button type="button" className={tema === 'claro' ? 'active' : ''} onClick={() => setTema('claro')}>
                ☀ Ejecutivo Claro
              </button>
              <button type="button" className={tema === 'oscuro' ? 'active' : ''} onClick={() => setTema('oscuro')}>
                🌙 Oscuro
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={exportando !== null}
              onClick={() => {
                if (!fichaRef.current) return;
                void ejecutar('preview-all', async () => {
                  const url = await generarPreviewElementoImagen(fichaRef.current!, fondoHex, 920);
                  setPreviewNombre(baseArchivo);
                  setPreviewUrl(url);
                });
              }}
            >
              {exportando === 'preview-all' ? '⏳ Generando…' : '👁 Vista previa PNG'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={exportando !== null}
              onClick={() => {
                if (!fichaRef.current) return;
                void ejecutar('png-all', () =>
                  exportarElementoImagen(fichaRef.current!, fondoHex, `${baseArchivo}.png`, 920),
                );
              }}
            >
              {exportando === 'png-all' ? '⏳ PNG…' : `🖼 Descargar PNG (${seccionesActivas.length})`}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={exportando !== null}
              onClick={() =>
                void ejecutar('pdf-all', () =>
                  exportarPerfilCorporativoPdf(
                    seccionesActivas,
                    `${baseArchivo}.pdf`,
                    seccionesActivas.length === TODAS_LAS_SECCIONES.length
                      ? 'DOSSIER COMPLETO'
                      : `${seccionesActivas.length} SECCIÓN(ES)`,
                  ),
                )
              }
            >
              {exportando === 'pdf-all' ? '⏳ PDF…' : `📄 Descargar PDF (${seccionesActivas.length})`}
            </button>
          </div>
        </div>

        {/* Selector de secciones puntuales a incluir */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap', paddingTop: '.6rem', borderTop: '1px solid var(--border)' }}>
          <span className="muted" style={{ fontSize: '.78rem', fontWeight: 600, marginRight: '.2rem' }}>
            Secciones en el dossier:
          </span>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            style={{ padding: '.2rem .55rem', fontSize: '.75rem' }}
            onClick={() => setSeleccionadas(TODAS_LAS_SECCIONES)}
          >
            Todas
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            style={{ padding: '.2rem .55rem', fontSize: '.75rem' }}
            onClick={() => setSeleccionadas(['mision', 'vision'])}
          >
            Solo Misión y Visión
          </button>
          <span className="muted" style={{ margin: '0 .15rem' }}>|</span>
          {SECCIONES_PERFIL_META.map((sec) => {
            const on = estaActiva(sec.id);
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => toggleSeccion(sec.id)}
                style={{
                  padding: '.22rem .6rem',
                  borderRadius: '999px',
                  fontSize: '.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: `1px solid ${on ? 'rgba(245, 158, 11, 0.55)' : 'var(--border)'}`,
                  background: on ? 'rgba(245, 158, 11, 0.16)' : 'transparent',
                  color: on ? '#fbbf24' : 'var(--muted)',
                }}
              >
                {on ? '✓ ' : ''}{sec.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenedor centrado en pantalla; el elemento exportable (fichaRef) no lleva margin:auto */}
      <div style={{ maxWidth: '940px', width: '100%', margin: '0 auto' }}>
        <div
          ref={fichaRef}
          style={{
            width: '100%',
            padding: '2rem 2.2rem',
            background: c.paper,
            color: c.text,
            border: `1px solid ${c.border}`,
            borderRadius: '12px',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.16)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            boxSizing: 'border-box',
          }}
        >
          {/* Membrete Ejecutivo */}
          <header
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem',
              flexWrap: 'wrap',
              paddingBottom: '1.1rem',
              borderBottom: `3px solid ${c.accentBar}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt={EMPRESA_NOMBRE}
                  style={{ width: '60px', height: '60px', objectFit: 'contain', borderRadius: '8px' }}
                />
              )}
              <div>
                <div
                  style={{
                    fontSize: '.72rem',
                    fontWeight: 800,
                    letterSpacing: '.12em',
                    textTransform: 'uppercase',
                    color: c.accent,
                  }}
                >
                  DOSSIER CORPORATIVO · IDENTIDAD INSTITUCIONAL
                </div>
                <h2 style={{ margin: '.18rem 0 0', fontSize: '1.5rem', fontWeight: 800, letterSpacing: '-.01em', color: c.text }}>
                  {EMPRESA_NOMBRE}
                </h2>
                <div style={{ fontSize: '.82rem', color: c.muted, marginTop: '.2rem' }}>
                  RIF: <strong style={{ color: c.text }}>{EMPRESA_RIF}</strong> · Ciudad Guayana, Estado Bolívar, Venezuela
                </div>
              </div>
            </div>

            <div
              style={{
                padding: '.55rem .9rem',
                borderRadius: '8px',
                background: c.highlight,
                border: `1px solid ${c.highlightBorder}`,
                textAlign: 'right',
                fontSize: '.78rem',
              }}
            >
              <div style={{ fontWeight: 800, color: c.accent }}>Alianza Estratégica CVM</div>
              <div style={{ color: c.text, fontWeight: 700, marginTop: '.1rem' }}>CVM-CM-026-2022</div>
              <div style={{ color: c.muted }}>03 de octubre de 2022</div>
            </div>
          </header>

          {/* 1. Quiénes Somos */}
          {estaActiva('quienes_somos') && (
            <section
              ref={setSeccionRef('quienes_somos')}
              style={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '8px',
                padding: '1.1rem 1.25rem',
              }}
            >
              {renderCabeceraSeccion('quienes_somos', '¿Quiénes Somos?', 'Quienes_Somos', 'Identidad e Historia')}
              <p style={{ margin: '0 0 .75rem', fontSize: '.9rem', lineHeight: 1.6, color: c.text }}>
                <strong>MINERAL GROUP GUAYANA, C.A.</strong> fue fundada en el año 2022 en Ciudad Guayana, Estado Bolívar,
                con el objetivo de consolidarse como empresa líder y competitiva en la comercialización y exportación de
                minerales estratégicos, comprometida con la innovación, la sostenibilidad y el desarrollo comunitario.
              </p>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: '.75rem',
                  paddingTop: '.7rem',
                  borderTop: `1px solid ${c.border}`,
                  fontSize: '.82rem',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: c.accent, marginBottom: '.2rem' }}>Socios de la Compañía</div>
                  <div style={{ color: c.text }}>• Manuel José Palma Gonzalez · C.I. V-18.336.951</div>
                  <div style={{ color: c.text }}>• Gregory Oswaldo Borges Bravo · C.I. V-15.282.835</div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: c.accent, marginBottom: '.2rem' }}>Sedes Registradas</div>
                  <div style={{ color: c.text }}>• Principal: Urb. Villa Betania, Mz 03, Parc. 15, Puerto Ordaz (ZP 8050)</div>
                  <div style={{ color: c.muted }}>• Operativa (Sistema): {EMPRESA_DOMICILIO}</div>
                </div>
              </div>
            </section>
          )}

          {/* 2. Qué Hacemos y Minerales */}
          {estaActiva('que_hacemos') && (
            <section
              ref={setSeccionRef('que_hacemos')}
              style={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '8px',
                padding: '1.1rem 1.25rem',
              }}
            >
              {renderCabeceraSeccion('que_hacemos', '¿Qué Hacemos? · Minerales Estratégicos', 'Que_Hacemos', 'Actividad Principal')}
              <p style={{ margin: '0 0 .75rem', fontSize: '.9rem', lineHeight: 1.6, color: c.text }}>
                Comercializamos y exportamos <strong>Estaño (Sn / Casiterita SnO₂)</strong>, <strong>Niobio (Nb)</strong>,{' '}
                <strong>Tantalio (Ta)</strong> y arenas de cola de material primario bajo Alianza Estratégica con la
                Corporación Venezolana de Minería (CVM), abasteciendo el mercado nacional e internacional.
              </p>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: '.75rem',
                  paddingTop: '.7rem',
                  borderTop: `1px solid ${c.border}`,
                  fontSize: '.82rem',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: c.accent, marginBottom: '.2rem' }}>Casiterita (Óxido de Estaño · SnO₂)</div>
                  <div style={{ color: c.muted, lineHeight: 1.5 }}>
                    Brillo adamantino, dureza 6–7 en escala de Mohs y densidad de 6,98–7,01 g/cm³. Tras fundición y
                    refinación se convierte en lingotes de estaño metálico (Sn).
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: c.accent, marginBottom: '.2rem' }}>Aplicaciones Industriales y Tecnológicas</div>
                  <div style={{ color: c.muted, lineHeight: 1.5 }}>
                    Fabricación de hojalata para envases de alta resistencia, catalizadores, sensores de gases,
                    varistores, conductores transparentes, electrodos electrocatalíticos y celdas fotovoltaicas.
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 3 & 4. Misión y Visión (cada una con su ref y descarga individual) */}
          {(estaActiva('mision') || estaActiva('vision')) && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                gap: '1rem',
              }}
            >
              {estaActiva('mision') && (
                <section
                  ref={setSeccionRef('mision')}
                  style={{
                    background: c.highlight,
                    border: `1px solid ${c.highlightBorder}`,
                    borderLeft: `4px solid ${c.accentBar}`,
                    borderRadius: '8px',
                    padding: '1.1rem 1.25rem',
                  }}
                >
                  {renderCabeceraSeccion('mision', 'Misión', 'Mision', 'Propósito')}
                  <p style={{ margin: 0, fontSize: '.92rem', lineHeight: 1.65, color: c.text }}>
                    Ser una empresa líder y competitiva en la comercialización de minerales estratégicos a nivel nacional e
                    internacional con excelencia y aporte al crecimiento económico de Venezuela.
                  </p>
                </section>
              )}

              {estaActiva('vision') && (
                <section
                  ref={setSeccionRef('vision')}
                  style={{
                    background: c.highlight,
                    border: `1px solid ${c.highlightBorder}`,
                    borderLeft: `4px solid ${c.accentBar}`,
                    borderRadius: '8px',
                    padding: '1.1rem 1.25rem',
                  }}
                >
                  {renderCabeceraSeccion('vision', 'Visión', 'Vision', 'Proyección')}
                  <p style={{ margin: 0, fontSize: '.92rem', lineHeight: 1.65, color: c.text }}>
                    Contribuir al crecimiento económico y transformación social a través de la comercialización y fundición
                    para obtener los lingotes de estaño y con los mismos abastecer el mercado nacional e internacional y
                    garantizar el suministro a largo plazo de este metal.
                  </p>
                </section>
              )}
            </div>
          )}

          {/* 5. Valores Corporativos */}
          {estaActiva('valores') && (
            <section
              ref={setSeccionRef('valores')}
              style={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '8px',
                padding: '1.1rem 1.25rem',
              }}
            >
              {renderCabeceraSeccion('valores', 'Valores y Pilares Corporativos', 'Valores', 'Principios')}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
                  gap: '.75rem',
                }}
              >
                {PILARES_CORPORATIVOS.map((v) => (
                  <div
                    key={v.titulo}
                    style={{
                      background: c.paper,
                      border: `1px solid ${c.border}`,
                      borderRadius: '8px',
                      padding: '.8rem .9rem',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '.86rem', color: c.accent, marginBottom: '.25rem' }}>
                      {v.titulo}
                    </div>
                    <div style={{ fontSize: '.8rem', lineHeight: 1.48, color: c.muted }}>
                      {v.detalle}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 6. Procesos Operativos y Centros de Acopio */}
          {estaActiva('procesos_acopio') && (
            <section
              ref={setSeccionRef('procesos_acopio')}
              style={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '8px',
                padding: '1.1rem 1.25rem',
              }}
            >
              {renderCabeceraSeccion('procesos_acopio', 'Procesos Operativos y Centros de Acopio', 'Procesos_y_Acopio', 'Operación')}
              <div
                style={{
                  marginBottom: '.8rem',
                  padding: '.6rem .85rem',
                  borderRadius: '6px',
                  background: c.badgeBg,
                  fontSize: '.83rem',
                  color: c.text,
                }}
              >
                <strong>Centros de Acopio asociados:</strong> Operación en red autorizada por la Corporación Venezolana de Minería (CVM) en el Estado Bolívar · Centro activo en sistema MGG: <strong>LA ESPERANZA</strong>.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '.45rem' }}>
                {PASOS_OPERATIVOS.map((paso, idx) => (
                  <div key={paso} style={{ display: 'flex', alignItems: 'flex-start', gap: '.65rem', fontSize: '.85rem' }}>
                    <span
                      style={{
                        minWidth: '22px',
                        height: '22px',
                        borderRadius: '999px',
                        background: c.accentBar,
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: '.75rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginTop: '1px',
                      }}
                    >
                      {idx + 1}
                    </span>
                    <span style={{ color: c.text, lineHeight: 1.5 }}>{paso}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 7. Trayectoria e Indicadores */}
          {estaActiva('trayectoria') && (
            <section
              ref={setSeccionRef('trayectoria')}
              style={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '8px',
                padding: '1.1rem 1.25rem',
              }}
            >
              {renderCabeceraSeccion('trayectoria', 'Trayectoria e Indicadores Clave', 'Trayectoria_Indicadores', 'Resultados')}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                  gap: '.65rem',
                  marginBottom: '.7rem',
                }}
              >
                {INDICADORES_TRAYECTORIA.map((m) => (
                  <div
                    key={m.etiqueta}
                    style={{
                      background: c.paper,
                      border: `1px solid ${c.border}`,
                      borderRadius: '8px',
                      padding: '.7rem .55rem',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '1.2rem', color: c.accent }}>{m.valor}</div>
                    <div style={{ fontSize: '.73rem', color: c.muted, marginTop: '.15rem' }}>{m.etiqueta}</div>
                  </div>
                ))}
              </div>
              <p style={{ margin: 0, fontSize: '.82rem', color: c.muted, lineHeight: 1.5 }}>
                Primera exportación concretada en marzo de 2023 hacia China tras acumular 120 toneladas en 2022;
                durante 2023–2024 se consolidaron 49 exportaciones y 1.578 toneladas despachadas.
              </p>
            </section>
          )}

          {/* Pie institucional limpio (sin datos de contacto del scraping) */}
          <footer
            style={{
              paddingTop: '.75rem',
              borderTop: `1px solid ${c.border}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '.5rem',
              fontSize: '.76rem',
              color: c.muted,
            }}
          >
            <span>{EMPRESA_NOMBRE} · RIF {EMPRESA_RIF}</span>
            <span>Documento Institucional · Recursos &amp; Documentación</span>
          </footer>
        </div>
      </div>

      {/* Modal de vista previa */}
      {previewUrl && (
        <Modal
          title="Vista previa · Perfil Corporativo MGG"
          onClose={() => setPreviewUrl(null)}
          size="lg"
          footer={
            <>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPreviewUrl(null)}>
                Cerrar
              </button>
              <a
                href={previewUrl}
                download={`${previewNombre}.png`}
                className="btn btn-sm btn-primary"
              >
                🖼 Descargar PNG
              </a>
            </>
          }
        >
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <img
              src={previewUrl}
              alt="Vista previa Perfil Corporativo MGG"
              style={{ maxWidth: '100%', borderRadius: '8px', border: '1px solid var(--border)' }}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
