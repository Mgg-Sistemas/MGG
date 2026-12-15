/* ============================================================
   MGG · Documentación · Perfil Corporativo (Quiénes somos, Misión,
   Visión, Valores, Minerales, Procesos y Exportación PNG / PDF)
   Fuente: Web oficial mineralgroupguayanaca.com.ve + datos del sistema.
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import {
  EMPRESA_DOMICILIO,
  EMPRESA_EMAIL,
  EMPRESA_NOMBRE,
  EMPRESA_RIF,
} from '@/shared/lib/empresa';
import { loadLogoDataUrl } from '@/shared/lib/pdfLogo';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import {
  exportarPerfilCorporativoImagen,
  exportarPerfilCorporativoPdf,
  generarPreviewPerfilCorporativo,
} from './perfilCorporativoExport';

type TemaFicha = 'oscuro' | 'claro';

const PILARES_CORPORATIVOS = [
  {
    titulo: 'Calidad y Trazabilidad',
    detalle: 'Verificación de procedencia, análisis de tenor en laboratorio interno y certificación global previa a exportación.',
  },
  {
    titulo: 'Sostenibilidad',
    detalle: 'Compromiso operativo con prácticas responsables en la extracción, acopio y comercialización de minerales.',
  },
  {
    titulo: 'Innovación Operativa',
    detalle: 'Optimización continua en recepción, homogenización, precintado y logística de exportación en sacos de 1.350 kg.',
  },
  {
    titulo: 'Desarrollo Comunitario',
    detalle: 'Contribución al crecimiento económico local y transformación productiva en el Estado Bolívar y Venezuela.',
  },
];

const PASOS_OPERATIVOS = [
  'Recepción del material (Casiterita) en el Centro de Acopio Principal.',
  'Verificación de procedencia y toma de muestras para determinar el tenor en el laboratorio interno.',
  'Precintado del material y almacenamiento temporal bajo resguardo.',
  'Homogenización del lote y muestreo de nuevo tenor en alianza con certificadora global.',
  'Envasado en sacos de 1.350 kg c/u, precintado y despacho en contenedor para exportación.',
];

const INDICADORES = [
  { valor: '2022', etiqueta: 'Fundación' },
  { valor: '49', etiqueta: 'Exportaciones' },
  { valor: '1.578 t', etiqueta: 'Toneladas Casiterita' },
  { valor: '61', etiqueta: 'Contenedores' },
  { valor: '75', etiqueta: 'Clientes' },
  { valor: '5 / 8', etiqueta: 'Centros de Acopio CVM*' },
];

export function PerfilCorporativoPanel() {
  const fichaRef = useRef<HTMLDivElement | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [tema, setTema] = useState<TemaFicha>('claro');
  const [exportando, setExportando] = useState<'png' | 'pdf' | 'preview' | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    loadLogoDataUrl()
      .then((url) => { if (vivo) setLogoUrl(url); })
      .catch(() => { /* sin logo embebido */ });
    return () => { vivo = false; };
  }, []);

  const esClaro = tema === 'claro';
  const fondoHex = esClaro ? '#ffffff' : '#0b1220';
  const fondoRgb: [number, number, number] = esClaro ? [255, 255, 255] : [11, 18, 32];

  const c = esClaro
    ? {
        bg: '#ffffff',
        card: '#f8fafc',
        cardAlt: '#fff7ed',
        text: '#0f172a',
        muted: '#475569',
        border: '#e2e8f0',
        accentBorder: '#fdba74',
        accent: '#c2410c',
        accentBg: '#ffedd5',
      }
    : {
        bg: '#0b1220',
        card: '#111827',
        cardAlt: 'rgba(245, 158, 11, 0.1)',
        text: '#f8fafc',
        muted: '#94a3b8',
        border: 'rgba(148, 163, 184, 0.22)',
        accentBorder: 'rgba(245, 158, 11, 0.45)',
        accent: '#fbbf24',
        accentBg: 'rgba(245, 158, 11, 0.18)',
      };

  const baseArchivo = `Perfil_Corporativo_MGG_${new Date().toISOString().slice(0, 10)}`;

  const ejecutarExport = async (
    tipo: 'png' | 'pdf' | 'preview',
    fn: (el: HTMLElement) => Promise<void>,
  ) => {
    if (!fichaRef.current) return;
    setExportando(tipo);
    try {
      await fn(fichaRef.current);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar la exportación', 'error');
    } finally {
      setExportando(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Barra de controles y descarga */}
      <div
        className="card"
        style={{
          padding: '.9rem 1.1rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '.75rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
          <span className="muted" style={{ fontSize: '.84rem' }}>Formato de ficha:</span>
          <div className="view-toggle" role="group" aria-label="Tema de la ficha corporativa" style={{ margin: 0 }}>
            <button type="button" className={tema === 'claro' ? 'active' : ''} onClick={() => setTema('claro')}>
              ☀ Claro (Impresión)
            </button>
            <button type="button" className={tema === 'oscuro' ? 'active' : ''} onClick={() => setTema('oscuro')}>
              🌙 Oscuro (Sistema)
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={exportando !== null}
            onClick={() =>
              void ejecutarExport('preview', async (el) => {
                const url = await generarPreviewPerfilCorporativo(el, fondoHex);
                setPreviewUrl(url);
              })
            }
          >
            {exportando === 'preview' ? '⏳ Generando…' : '👁 Vista previa'}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            disabled={exportando !== null}
            onClick={() =>
              void ejecutarExport('png', (el) =>
                exportarPerfilCorporativoImagen(el, fondoHex, `${baseArchivo}.png`),
              )
            }
          >
            {exportando === 'png' ? '⏳ PNG…' : '🖼 Descargar Imagen (PNG)'}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={exportando !== null}
            onClick={() =>
              void ejecutarExport('pdf', (el) =>
                exportarPerfilCorporativoPdf(el, fondoRgb, fondoHex, `${baseArchivo}.pdf`),
              )
            }
          >
            {exportando === 'pdf' ? '⏳ PDF…' : '📄 Descargar PDF'}
          </button>
        </div>
      </div>

      {/* Lienzo exportable del Dossier Corporativo */}
      <div
        className="card"
        style={{
          padding: '.75rem',
          background: c.bg,
          border: `1px solid ${c.border}`,
        }}
      >
        <div
          ref={fichaRef}
          style={{
            maxWidth: '980px',
            margin: '0 auto',
            padding: '1.6rem 1.8rem',
            background: c.bg,
            color: c.text,
            borderRadius: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}
        >
          {/* Membrete Oficial */}
          <header
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem',
              flexWrap: 'wrap',
              paddingBottom: '1rem',
              borderBottom: `2.5px solid ${c.accent}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '.9rem' }}>
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt={EMPRESA_NOMBRE}
                  style={{ width: '58px', height: '58px', objectFit: 'contain', borderRadius: '8px' }}
                />
              )}
              <div>
                <div style={{ fontSize: '.74rem', fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: c.accent }}>
                  DOSSIER INSTITUCIONAL · PERFIL CORPORATIVO
                </div>
                <h2 style={{ margin: '.15rem 0 0', fontSize: '1.45rem', fontWeight: 800, color: c.text }}>
                  {EMPRESA_NOMBRE}
                </h2>
                <div style={{ fontSize: '.82rem', color: c.muted, marginTop: '.15rem' }}>
                  RIF: <strong>{EMPRESA_RIF}</strong> · Fundada en 2022 · Ciudad Guayana, Estado Bolívar, Venezuela
                </div>
              </div>
            </div>

            <div
              style={{
                padding: '.5rem .8rem',
                borderRadius: '8px',
                background: c.cardAlt,
                border: `1px solid ${c.accentBorder}`,
                textAlign: 'right',
                fontSize: '.78rem',
              }}
            >
              <div style={{ fontWeight: 700, color: c.accent }}>Alianza Estratégica CVM</div>
              <div style={{ color: c.text, fontWeight: 600 }}>CVM-CM-026-2022</div>
              <div style={{ color: c.muted }}>Formalizada el 03/10/2022</div>
            </div>
          </header>

          {/* Quiénes Somos + Qué Hacemos */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: '1rem',
            }}
          >
            <article style={{ background: c.card, border: `1px solid ${c.border}`, borderRadius: '10px', padding: '1rem 1.1rem' }}>
              <h3 style={{ margin: '0 0 .5rem', fontSize: '1rem', fontWeight: 800, color: c.accent }}>
                ¿Quiénes Somos?
              </h3>
              <p style={{ margin: '0 0 .6rem', fontSize: '.86rem', lineHeight: 1.55, color: c.text }}>
                <strong>MINERAL GROUP GUAYANA, C.A.</strong> fue fundada en 2022 en Ciudad Guayana, Estado Bolívar,
                como empresa líder y competitiva en la comercialización y exportación de minerales estratégicos,
                comprometida con la innovación, la sostenibilidad y el desarrollo comunitario.
              </p>
              <div style={{ fontSize: '.8rem', color: c.muted, borderTop: `1px dashed ${c.border}`, paddingTop: '.55rem' }}>
                <div><strong>Socios de la Compañía:</strong></div>
                <div>• Manuel José Palma Gonzalez (C.I. V-18.336.951)</div>
                <div>• Gregory Oswaldo Borges Bravo (C.I. V-15.282.835)</div>
              </div>
            </article>

            <article style={{ background: c.card, border: `1px solid ${c.border}`, borderRadius: '10px', padding: '1rem 1.1rem' }}>
              <h3 style={{ margin: '0 0 .5rem', fontSize: '1rem', fontWeight: 800, color: c.accent }}>
                ¿Qué Hacemos?
              </h3>
              <p style={{ margin: '0 0 .6rem', fontSize: '.86rem', lineHeight: 1.55, color: c.text }}>
                Comercializamos y exportamos <strong>Estaño (Sn / Casiterita SnO₂)</strong>, <strong>Niobio (Nb)</strong>,{' '}
                <strong>Tantalio (Ta)</strong> y arenas de cola de material primario bajo alianza con la Corporación
                Venezolana de Minería (CVM), abasteciendo la industria nacional e internacional.
              </p>
              <div style={{ fontSize: '.8rem', color: c.muted, borderTop: `1px dashed ${c.border}`, paddingTop: '.55rem' }}>
                <strong>Ficha técnica Casiterita (SnO₂):</strong> Dureza 6–7 Mohs · Densidad 6,98–7,01 g/cm³ · Brillo adamantino ·
                Usos en hojalata, catalizadores, sensores de gases, varistores, conductores transparentes y celdas fotovoltaicas.
              </div>
            </article>
          </section>

          {/* Misión y Visión */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: '1rem',
            }}
          >
            <article style={{ background: c.cardAlt, border: `1px solid ${c.accentBorder}`, borderRadius: '10px', padding: '1rem 1.1rem' }}>
              <h3 style={{ margin: '0 0 .45rem', fontSize: '1rem', fontWeight: 800, color: c.accent }}>
                Misión
              </h3>
              <p style={{ margin: 0, fontSize: '.87rem', lineHeight: 1.55, color: c.text }}>
                Ser una empresa líder y competitiva en la comercialización de minerales estratégicos a nivel nacional e
                internacional con excelencia y aporte al crecimiento económico de Venezuela.
              </p>
            </article>

            <article style={{ background: c.cardAlt, border: `1px solid ${c.accentBorder}`, borderRadius: '10px', padding: '1rem 1.1rem' }}>
              <h3 style={{ margin: '0 0 .45rem', fontSize: '1rem', fontWeight: 800, color: c.accent }}>
                Visión
              </h3>
              <p style={{ margin: 0, fontSize: '.87rem', lineHeight: 1.55, color: c.text }}>
                Contribuir al crecimiento económico y transformación social a través de la comercialización y fundición
                para obtener los lingotes de estaño y con los mismos abastecer el mercado nacional e internacional y
                garantizar el suministro a largo plazo de este metal.
              </p>
            </article>
          </section>

          {/* Valores y Pilares */}
          <section>
            <h3 style={{ margin: '0 0 .55rem', fontSize: '1rem', fontWeight: 800, color: c.accent }}>
              Valores y Pilares Corporativos
            </h3>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: '.75rem',
              }}
            >
              {PILARES_CORPORATIVOS.map((v) => (
                <div
                  key={v.titulo}
                  style={{
                    background: c.card,
                    border: `1px solid ${c.border}`,
                    borderRadius: '8px',
                    padding: '.75rem .85rem',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '.86rem', color: c.text, marginBottom: '.25rem' }}>
                    {v.titulo}
                  </div>
                  <div style={{ fontSize: '.79rem', lineHeight: 1.45, color: c.muted }}>
                    {v.detalle}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Indicadores + Proceso Operativo */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: '1rem',
            }}
          >
            <div style={{ background: c.card, border: `1px solid ${c.border}`, borderRadius: '10px', padding: '1rem 1.1rem' }}>
              <h3 style={{ margin: '0 0 .6rem', fontSize: '1rem', fontWeight: 800, color: c.accent }}>
                Trayectoria e Indicadores
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '.55rem' }}>
                {INDICADORES.map((m) => (
                  <div
                    key={m.etiqueta}
                    style={{
                      background: c.bg,
                      border: `1px solid ${c.border}`,
                      borderRadius: '8px',
                      padding: '.55rem .45rem',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '1.1rem', color: c.accent }}>{m.valor}</div>
                    <div style={{ fontSize: '.7rem', color: c.muted, marginTop: '.1rem' }}>{m.etiqueta}</div>
                  </div>
                ))}
              </div>
              <p style={{ margin: '.65rem 0 0', fontSize: '.77rem', color: c.muted, lineHeight: 1.45 }}>
                Primera exportación concretada en marzo de 2023 hacia China tras acumular 120 t en 2022.
                *La web reporta 5 centros de acopio autorizados en el texto y 8 en su banner principal.
              </p>
            </div>

            <div style={{ background: c.card, border: `1px solid ${c.border}`, borderRadius: '10px', padding: '1rem 1.1rem' }}>
              <h3 style={{ margin: '0 0 .55rem', fontSize: '1rem', fontWeight: 800, color: c.accent }}>
                Proceso Operativo y Acopio
              </h3>
              <ol style={{ margin: 0, paddingLeft: '1.15rem', display: 'flex', flexDirection: 'column', gap: '.35rem', fontSize: '.81rem', color: c.text }}>
                {PASOS_OPERATIVOS.map((paso) => (
                  <li key={paso} style={{ lineHeight: 1.4 }}>{paso}</li>
                ))}
              </ol>
            </div>
          </section>

          {/* Pie de contacto y sedes */}
          <footer
            style={{
              background: c.card,
              border: `1px solid ${c.border}`,
              borderRadius: '10px',
              padding: '.85rem 1.1rem',
              display: 'flex',
              justifyContent: 'space-between',
              gap: '1rem',
              flexWrap: 'wrap',
              fontSize: '.8rem',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, color: c.accent, marginBottom: '.2rem' }}>Ubicación y Sedes</div>
              <div style={{ color: c.text }}>
                <strong>Sede Principal (Web):</strong> Calle Manzana 03, parcela N° 15, Urb. Villa Betania, Puerto Ordaz, Ciudad Guayana, Edo. Bolívar, ZP 8050.
              </div>
              <div style={{ color: c.muted }}>
                <strong>Domicilio Operativo (Sistema):</strong> {EMPRESA_DOMICILIO}
              </div>
            </div>

            <div style={{ minWidth: '240px' }}>
              <div style={{ fontWeight: 700, color: c.accent, marginBottom: '.2rem' }}>Canales de Contacto</div>
              <div style={{ color: c.text }}>WhatsApp: +58 424 9349731 · Web: mineralgroupguayanaca.com.ve</div>
              <div style={{ color: c.muted }}>
                Correos: ventas@mineralgroupguayanaca.com.ve · info@mineralgroupguayanaca.com.ve · {EMPRESA_EMAIL}
              </div>
              <div style={{ color: c.muted }}>Instagram: @mineralgroupguayana · Facebook: Mineral Group Guayana</div>
            </div>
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
                download={`${baseArchivo}.png`}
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
