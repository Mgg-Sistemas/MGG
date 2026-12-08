import { useState } from 'react';
import { Link } from 'react-router-dom';

export type CategoriaDiagrama =
  | 'TODOS'
  | 'FISCAL_RETENCIONES'
  | 'COMPRAS_DELIVERY'
  | 'MINERAL_FUNDICION'
  | 'ALMACEN_TRASLADOS'
  | 'COMBUSTIBLE_FLOTA'
  | 'TESORERIA_CONTABILIDAD'
  | 'SISTEMA_CONFIG';

interface CategoriaFiltro {
  id: CategoriaDiagrama;
  label: string;
  icono: string;
  conteo: number;
}

const CATEGORIAS: CategoriaFiltro[] = [
  { id: 'TODOS', label: 'Todos los flujos', icono: '🗺️', conteo: 8 },
  { id: 'FISCAL_RETENCIONES', label: 'Retenciones y Reintegros', icono: '🧾', conteo: 2 },
  { id: 'COMPRAS_DELIVERY', label: 'Compras, SP y Delivery', icono: '🛒', conteo: 2 },
  { id: 'MINERAL_FUNDICION', label: 'Casiterita y Fundición', icono: '🔥', conteo: 1 },
  { id: 'ALMACEN_TRASLADOS', label: 'Almacén y Traslados', icono: '📦', conteo: 1 },
  { id: 'COMBUSTIBLE_FLOTA', label: 'Combustible y Flota', icono: '🚜', conteo: 1 },
  { id: 'TESORERIA_CONTABILIDAD', label: 'Tesorería, Tasas y Conciliación', icono: '💵', conteo: 1 },
];

function DefsFlechas() {
  return (
    <defs>
      <marker id="mgg-arr-orange" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#ff8a00" />
      </marker>
      <marker id="mgg-arr-sky" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#4aa8ff" />
      </marker>
      <marker id="mgg-arr-green" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#29c081" />
      </marker>
      <marker id="mgg-arr-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#ffd54a" />
      </marker>
      <marker id="mgg-arr-rose" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4f5e" />
      </marker>
    </defs>
  );
}

export function DiagramasFlujos() {
  const [categoriaActiva, setCategoriaActiva] = useState<CategoriaDiagrama>('TODOS');
  const coincide = (cat: CategoriaDiagrama) => categoriaActiva === 'TODOS' || categoriaActiva === cat;

  return (
    <div style={{ display: 'grid', gap: '1.25rem' }}>
      {/* Encabezado, filtros por circuito y leyenda oficial de simbología */}
      <div className="mgg-diagram-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '.75rem' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '.5rem' }}>
              <span style={{ width: '9px', height: '9px', borderRadius: '999px', background: '#ff8a00', display: 'inline-block' }} />
              Diagramas Visuales de Procesos MGG
            </h2>
            <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.82rem' }}>
              Circuitos críticos, bifurcaciones de decisión y controles fiscales/operativos de Mineral Group Guayana, C.A.
            </p>
          </div>
          <span
            style={{
              fontSize: '.72rem',
              fontFamily: 'ui-monospace, monospace',
              fontWeight: 700,
              padding: '.3rem .65rem',
              borderRadius: '6px',
              background: 'rgba(255, 138, 0, 0.14)',
              color: '#ffd07a',
              border: '1px solid rgba(255, 138, 0, 0.35)',
            }}
          >
            SNAT/2025/000054 · DECRETO 1.808 · ISAE CARONÍ
          </span>
        </div>

        {/* Filtros por categoría */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem', paddingTop: '.4rem', borderTop: '1px solid var(--border)' }}>
          {CATEGORIAS.map((cat) => {
            const activa = categoriaActiva === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoriaActiva(cat.id)}
                className={`mgg-area-btn ${activa ? 'active' : ''}`}
              >
                <span>{cat.icono}</span>
                <span>{cat.label}</span>
                <span className="mgg-area-count">{cat.conteo}</span>
              </button>
            );
          })}
        </div>

        {/* Leyenda de simbología */}
        <div style={{ padding: '.75rem', borderRadius: '10px', background: 'rgba(7,8,11,0.55)', border: '1px solid var(--border)' }}>
          <div style={{ fontSize: '.72rem', fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: '#ffd07a', marginBottom: '.5rem' }}>
            Simbología empleada en los diagramas
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.5rem', fontSize: '.78rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem' }}>
              <span style={{ width: '12px', height: '12px', borderRadius: '999px', background: '#4aa8ff', flexShrink: 0 }} />
              <span>Proceso / Acción</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem' }}>
              <span style={{ width: '11px', height: '11px', transform: 'rotate(45deg)', borderRadius: '2px', background: '#ffd54a', flexShrink: 0 }} />
              <span>Decisión / Bifurcación</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem' }}>
              <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#29c081', flexShrink: 0 }} />
              <span>Documento / Cierre OK</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem' }}>
              <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#ef4f5e', flexShrink: 0 }} />
              <span>Bloqueo / Retorno</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem' }}>
              <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#ff8a00', flexShrink: 0 }} />
              <span>Regla Fiscal / MGG</span>
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* DIAGRAMA 1: CICLO DE RETENCIONES (IVA, ISLR, ISAE CARONÍ) & REINTEGROS */}
      {/* ===================================================================== */}
      {coincide('FISCAL_RETENCIONES') && (
        <section className="mgg-diagram-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '.75rem' }}>
            <div>
              <span style={{ fontSize: '.7rem', fontWeight: 700, padding: '.15rem .5rem', borderRadius: '4px', background: 'rgba(41, 192, 129, 0.14)', color: '#29c081', fontFamily: 'ui-monospace, monospace' }}>
                CASO 01 · RETENCIONES Y REINTEGROS
              </span>
              <h3 style={{ margin: '.35rem 0 .15rem', fontSize: '1.05rem' }}>
                Ciclo Legal de Retenciones MGG (IVA 75/100 %, ISLR Decreto 1.808, ISAE Caroní) y Reintegros
              </h3>
              <p className="muted" style={{ margin: 0, fontSize: '.82rem' }}>
                Flujo unificado desde OC/Buzón Móvil con bifurcación entre Deducción al Pago vs Pago 100 % con Reintegro en Tesorería.
              </p>
            </div>
            <Link to="/app/retenciones" className="btn btn-sm btn-ghost">Abrir Retenciones ↗</Link>
          </div>

          <div className="mgg-diagram-svg-wrap">
            <svg viewBox="0 0 780 210" style={{ width: '100%', minWidth: '680px', height: 'auto' }} fill="none">
              <DefsFlechas />
              {/* Nodo 1: Origen */}
              <rect x="8" y="64" width="132" height="68" rx="8" fill="#161c25" stroke="#4aa8ff" strokeWidth="1.6" />
              <text x="74" y="84" fill="#4aa8ff" fontSize="9" fontWeight="bold" textAnchor="middle">1. ORIGEN FACTURA</text>
              <text x="74" y="100" fill="#e7ecf3" fontSize="8.5" textAnchor="middle">Por hacer (OC / Compra)</text>
              <text x="74" y="114" fill="#9aa6b5" fontSize="8" textAnchor="middle">o Buzón Móvil + Soporte</text>

              <line x1="140" y1="98" x2="174" y2="98" stroke="#4aa8ff" strokeWidth="1.8" markerEnd="url(#mgg-arr-sky)" />

              {/* Nodo 2: Régimen MGG */}
              <rect x="176" y="54" width="164" height="88" rx="8" fill="#161c25" stroke="#ff8a00" strokeWidth="1.7" />
              <text x="258" y="74" fill="#ffa733" fontSize="9" fontWeight="bold" textAnchor="middle">2. CÁLCULO Y RÉGIMEN MGG</text>
              <text x="258" y="90" fill="#e7ecf3" fontSize="8" textAnchor="middle">IVA: Especial (Monto o % Calcula)</text>
              <text x="258" y="104" fill="#e7ecf3" fontSize="8" textAnchor="middle">ISLR (D.1808): Base sin IVA</text>
              <text x="258" y="118" fill="#29c081" fontSize="8" fontWeight="bold" textAnchor="middle">ISAE Caroní activo · Sin Timbre</text>
              <text x="258" y="132" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Tasa BCV automática por fecha</text>

              <line x1="340" y1="98" x2="374" y2="98" stroke="#ff8a00" strokeWidth="1.8" markerEnd="url(#mgg-arr-orange)" />

              {/* Rombo: ¿Ya se pagó al 100%? */}
              <polygon points="445,46 515,98 445,150 375,98" fill="#1a2230" stroke="#ffd54a" strokeWidth="1.8" />
              <text x="445" y="93" fill="#ffd54a" fontSize="8.5" fontWeight="bold" textAnchor="middle">¿Ya pagado</text>
              <text x="445" y="106" fill="#e7ecf3" fontSize="8.5" fontWeight="bold" textAnchor="middle">al 100 %?</text>

              {/* Rama NO -> Deducción directa */}
              <path d="M 498,74 L 548,38" stroke="#29c081" strokeWidth="1.8" markerEnd="url(#mgg-arr-green)" />
              <text x="515" y="45" fill="#29c081" fontSize="8" fontWeight="bold">NO (Normal)</text>
              <rect x="550" y="10" width="220" height="62" rx="8" fill="rgba(41,192,129,0.10)" stroke="#29c081" strokeWidth="1.6" />
              <text x="660" y="30" fill="#29c081" fontSize="9" fontWeight="bold" textAnchor="middle">DEDUCCIÓN AL PAGO</text>
              <text x="660" y="45" fill="#e7ecf3" fontSize="8" textAnchor="middle">Tesorería paga neto (Total − Retenido)</text>
              <text x="660" y="59" fill="#9aa6b5" fontSize="8" textAnchor="middle">PDF Original/Copia + TXT/XML SENIAT</text>

              {/* Rama SÍ -> Espera Reintegro */}
              <path d="M 498,122 L 548,154" stroke="#ff8a00" strokeWidth="1.8" markerEnd="url(#mgg-arr-orange)" />
              <text x="512" y="156" fill="#ffa733" fontSize="8" fontWeight="bold">SÍ (100 %)</text>
              <rect x="550" y="122" width="220" height="76" rx="8" fill="rgba(255,138,0,0.12)" stroke="#ff8a00" strokeWidth="1.7" />
              <text x="660" y="142" fill="#ffa733" fontSize="9" fontWeight="bold" textAnchor="middle">COLA «REINTEGROS PENDIENTES»</text>
              <text x="660" y="157" fill="#e7ecf3" fontSize="8" textAnchor="middle">Se emite R14 / ISLR / ISAE al proveedor</text>
              <text x="660" y="171" fill="#e7ecf3" fontSize="8" textAnchor="middle">Cobrar o Vincular ingreso en Tesorería</text>
              <text x="660" y="185" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Contador de días · Trazabilidad persistente</text>
            </svg>
          </div>

          <div className="mgg-diagram-steps">
            <div className="mgg-diagram-step">
              <strong style={{ color: '#4aa8ff', fontSize: '.78rem' }}>IVA: Monto vs % Calcula</strong>
              <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                En Modo Rápido elige escribir el monto del IVA impreso o activar «% Calcula» (16 %, 8 %, 0 %) para desglose automático.
              </p>
            </div>
            <div className="mgg-diagram-step">
              <strong style={{ color: '#ffa733', fontSize: '.78rem' }}>Bloqueo Decreto 1.808</strong>
              <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                Si la factura tiene IVA, impide registrar ISLR o ISAE sobre el total bruto con IVA incluido.
              </p>
            </div>
            <div className="mgg-diagram-step">
              <strong style={{ color: '#29c081', fontSize: '.78rem' }}>Cola Parcial y «No aplica»</strong>
              <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                Si retienes IVA pero falta ISLR/ISAE, la factura sigue en «Por hacer» hasta retenerlo o marcar «No aplica».
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* DIAGRAMA 2: BUZÓN MÓVIL & AUDITORÍA DE DOCUMENTOS EXTERNOS             */}
      {/* ===================================================================== */}
      {coincide('FISCAL_RETENCIONES') && (
        <section className="mgg-diagram-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '.75rem' }}>
            <div>
              <span style={{ fontSize: '.7rem', fontWeight: 700, padding: '.15rem .5rem', borderRadius: '4px', background: 'rgba(74, 168, 255, 0.14)', color: '#4aa8ff', fontFamily: 'ui-monospace, monospace' }}>
                CASO 02 · BUZÓN MÓVIL Y COMPARATIVA
              </span>
              <h3 style={{ margin: '.35rem 0 .15rem', fontSize: '1.05rem' }}>
                Recepción de Facturas desde Teléfono, Edición Fiscal y Declaraciones SENIAT
              </h3>
            </div>
            <Link to="/app/conciliacion" className="btn btn-sm btn-ghost">Abrir Conciliación ↗</Link>
          </div>
          <div className="mgg-diagram-svg-wrap">
            <svg viewBox="0 0 760 135" style={{ width: '100%', minWidth: '640px', height: 'auto' }} fill="none">
              <DefsFlechas />
              <rect x="8" y="34" width="150" height="64" rx="8" fill="#161c25" stroke="#4aa8ff" strokeWidth="1.5" />
              <text x="83" y="55" fill="#4aa8ff" fontSize="8.8" fontWeight="bold" textAnchor="middle">📱 BUZÓN MÓVIL</text>
              <text x="83" y="70" fill="#e7ecf3" fontSize="8" textAnchor="middle">Operador toma foto / PDF</text>
              <text x="83" y="83" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Filtro: Fecha carga o factura</text>

              <line x1="158" y1="66" x2="196" y2="66" stroke="#4aa8ff" strokeWidth="1.8" markerEnd="url(#mgg-arr-sky)" />

              <rect x="198" y="34" width="166" height="64" rx="8" fill="#161c25" stroke="#ffd54a" strokeWidth="1.5" />
              <text x="281" y="55" fill="#ffd54a" fontSize="8.8" fontWeight="bold" textAnchor="middle">✎ EDICIÓN / ENSAMBLAJE</text>
              <text x="281" y="70" fill="#e7ecf3" fontSize="8" textAnchor="middle">Editar RIF / N° / Moneda</text>
              <text x="281" y="83" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Vista soporte original lado a lado</text>

              <line x1="364" y1="66" x2="402" y2="66" stroke="#ffd54a" strokeWidth="1.8" markerEnd="url(#mgg-arr-amber)" />

              <rect x="404" y="34" width="160" height="64" rx="8" fill="#161c25" stroke="#ff8a00" strokeWidth="1.5" />
              <text x="484" y="55" fill="#ffa733" fontSize="8.8" fontWeight="bold" textAnchor="middle">🧾 LIBRO Y REPORTES</text>
              <text x="484" y="70" fill="#e7ecf3" fontSize="8" textAnchor="middle">TXT IVA · XML ISLR · ISAE</text>
              <text x="484" y="83" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Comprobante ARC anual</text>

              <line x1="564" y1="66" x2="602" y2="66" stroke="#29c081" strokeWidth="1.8" markerEnd="url(#mgg-arr-green)" />

              <rect x="604" y="34" width="148" height="64" rx="8" fill="rgba(41,192,129,0.12)" stroke="#29c081" strokeWidth="1.6" />
              <text x="678" y="55" fill="#29c081" fontSize="8.8" fontWeight="bold" textAnchor="middle">🧮 CONCILIACIÓN</text>
              <text x="678" y="70" fill="#e7ecf3" fontSize="8" textAnchor="middle">Cruce OC + Pago + Retención</text>
              <text x="678" y="83" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Auditoría completa de cambios</text>
            </svg>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* DIAGRAMA 3 & 4: COMPRAS (SP -> ALMACÉN -> MULTI-OC) Y DELIVERY        */}
      {/* ===================================================================== */}
      {coincide('COMPRAS_DELIVERY') && (
        <>
          <section className="mgg-diagram-card">
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '.75rem' }}>
              <div>
                <span style={{ fontSize: '.7rem', fontWeight: 700, padding: '.15rem .5rem', borderRadius: '4px', background: 'rgba(74, 168, 255, 0.14)', color: '#4aa8ff', fontFamily: 'ui-monospace, monospace' }}>
                  CASO 03 · PEDIDOS Y COMPRAS
                </span>
                <h3 style={{ margin: '.35rem 0 .15rem', fontSize: '1.05rem' }}>
                  Flujo SP → Almacén → Cotización Única o Multi-Proveedor → OC
                </h3>
              </div>
              <Link to="/app/pedidos" className="btn btn-sm btn-ghost">Abrir Pedidos ↗</Link>
            </div>
            <div className="mgg-diagram-svg-wrap">
              <svg viewBox="0 0 760 155" style={{ width: '100%', minWidth: '660px', height: 'auto' }} fill="none">
                <DefsFlechas />
                <rect x="8" y="42" width="120" height="58" rx="8" fill="#161c25" stroke="#4aa8ff" strokeWidth="1.6" />
                <text x="68" y="64" fill="#4aa8ff" fontSize="8.8" fontWeight="bold" textAnchor="middle">1. SOLICITUD (SP)</text>
                <text x="68" y="80" fill="#e7ecf3" fontSize="8" textAnchor="middle">+ Nueva solicitud</text>

                <line x1="128" y1="71" x2="158" y2="71" stroke="#4aa8ff" strokeWidth="1.8" markerEnd="url(#mgg-arr-sky)" />

                <rect x="160" y="42" width="126" height="58" rx="8" fill="#161c25" stroke="#ffd54a" strokeWidth="1.6" />
                <text x="223" y="64" fill="#ffd54a" fontSize="8.8" fontWeight="bold" textAnchor="middle">2. ALMACÉN / STOCK</text>
                <text x="223" y="80" fill="#e7ecf3" fontSize="8" textAnchor="middle">Despacha o pasa faltante</text>

                <line x1="286" y1="71" x2="316" y2="71" stroke="#ffd54a" strokeWidth="1.8" markerEnd="url(#mgg-arr-amber)" />

                <polygon points="376,28 436,71 376,114 316,71" fill="#1a2230" stroke="#ffd54a" strokeWidth="1.8" />
                <text x="376" y="67" fill="#ffd54a" fontSize="8.5" fontWeight="bold" textAnchor="middle">¿Adjudicar</text>
                <text x="376" y="79" fill="#e7ecf3" fontSize="8.5" fontWeight="bold" textAnchor="middle">Ofertas?</text>

                <path d="M 420,52 L 462,30" stroke="#ff8a00" strokeWidth="1.6" markerEnd="url(#mgg-arr-orange)" />
                <rect x="464" y="10" width="144" height="42" rx="6" fill="#161c25" stroke="#ff8a00" strokeWidth="1.5" />
                <text x="536" y="27" fill="#ffa733" fontSize="8.5" fontWeight="bold" textAnchor="middle">1 PROVEEDOR</text>
                <text x="536" y="41" fill="#e7ecf3" fontSize="8" textAnchor="middle">Genera OC única estándar</text>

                <path d="M 420,90 L 462,110" stroke="#ff8a00" strokeWidth="1.6" markerEnd="url(#mgg-arr-orange)" />
                <rect x="464" y="88" width="144" height="48" rx="6" fill="rgba(255,138,0,0.12)" stroke="#ff8a00" strokeWidth="1.6" />
                <text x="536" y="107" fill="#ffa733" fontSize="8.5" fontWeight="bold" textAnchor="middle">MULTI-PROVEEDOR</text>
                <text x="536" y="122" fill="#e7ecf3" fontSize="8" textAnchor="middle">Sub-OC por renglón y unidad</text>

                <path d="M 608,32 L 642,56" stroke="#29c081" strokeWidth="1.6" markerEnd="url(#mgg-arr-green)" />
                <path d="M 608,112 L 642,88" stroke="#29c081" strokeWidth="1.6" markerEnd="url(#mgg-arr-green)" />

                <rect x="644" y="38" width="110" height="66" rx="8" fill="rgba(41,192,129,0.12)" stroke="#29c081" strokeWidth="1.6" />
                <text x="699" y="59" fill="#29c081" fontSize="8.8" fontWeight="bold" textAnchor="middle">APROBAR OC</text>
                <text x="699" y="75" fill="#e7ecf3" fontSize="8" textAnchor="middle">Tesorería → Pago</text>
                <text x="699" y="89" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Delivery / Recepción</text>
              </svg>
            </div>
          </section>

          <section className="mgg-diagram-card">
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '.75rem' }}>
              <div>
                <span style={{ fontSize: '.7rem', fontWeight: 700, padding: '.15rem .5rem', borderRadius: '4px', background: 'rgba(255, 213, 74, 0.14)', color: '#ffd54a', fontFamily: 'ui-monospace, monospace' }}>
                  CASO 04 · LOGÍSTICA Y DELIVERY
                </span>
                <h3 style={{ margin: '.35rem 0 .15rem', fontSize: '1.05rem' }}>
                  Cadena de Custodia Delivery (Motorizado / Carga Pesada → Almacén)
                </h3>
              </div>
              <Link to="/app/delivery" className="btn btn-sm btn-ghost">Abrir Delivery ↗</Link>
            </div>
            <div className="mgg-diagram-steps">
              <div className="mgg-diagram-step" style={{ borderColor: 'rgba(74,168,255,0.4)' }}>
                <strong style={{ color: '#4aa8ff', fontSize: '.8rem' }}>1. OC Pagada lista</strong>
                <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                  Se asigna ruta al chofer o motorizado con dirección exacta del proveedor.
                </p>
              </div>
              <div className="mgg-diagram-step" style={{ borderColor: 'rgba(255,138,0,0.4)' }}>
                <strong style={{ color: '#ffa733', fontSize: '.8rem' }}>2. Retiro confirmado</strong>
                <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                  En la vista móvil registra el retiro en sitio junto con la factura del proveedor.
                </p>
              </div>
              <div className="mgg-diagram-step" style={{ borderColor: 'rgba(255,213,74,0.4)' }}>
                <strong style={{ color: '#ffd54a', fontSize: '.8rem' }}>3. Entrega en Planta/Mina</strong>
                <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                  Cierre con foto de evidencia (directa o opcional según regla) y ubicación de descarga.
                </p>
              </div>
              <div className="mgg-diagram-step" style={{ borderColor: 'rgba(41,192,129,0.4)' }}>
                <strong style={{ color: '#29c081', fontSize: '.8rem' }}>4. Ingreso a Inventario</strong>
                <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                  Almacén recibe conforme y la factura alimenta la cola de Retenciones.
                </p>
              </div>
            </div>
          </section>
        </>
      )}

      {/* ===================================================================== */}
      {/* DIAGRAMA 5: RECEPCIONES DE CASITERITA, COPIAS & FUNDICIÓN             */}
      {/* ===================================================================== */}
      {coincide('MINERAL_FUNDICION') && (
        <section className="mgg-diagram-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '.75rem' }}>
            <div>
              <span style={{ fontSize: '.7rem', fontWeight: 700, padding: '.15rem .5rem', borderRadius: '4px', background: 'rgba(255, 138, 0, 0.16)', color: '#ffa733', fontFamily: 'ui-monospace, monospace' }}>
                CASO 05 · RECEPCIONES DE CASITERITA Y FUNDICIÓN
              </span>
              <h3 style={{ margin: '.35rem 0 .15rem', fontSize: '1.05rem' }}>
                Flujo Multi-Centro → Recepción General (Copias Congeladas) → Fundición → Reporte WhatsApp
              </h3>
            </div>
            <Link to="/app/recepciones" className="btn btn-sm btn-ghost">Abrir Recepciones ↗</Link>
          </div>

          <div className="mgg-diagram-svg-wrap">
            <svg viewBox="0 0 770 175" style={{ width: '100%', minWidth: '660px', height: 'auto' }} fill="none">
              <DefsFlechas />
              {/* 3 Centros */}
              <rect x="8" y="10" width="165" height="38" rx="6" fill="#161c25" stroke="#4aa8ff" strokeWidth="1.4" />
              <text x="90" y="28" fill="#4aa8ff" fontSize="8.2" fontWeight="bold" textAnchor="middle">LA ESPERANZA</text>
              <text x="90" y="40" fill="#e7ecf3" fontSize="7.6" textAnchor="middle">Pesaje húmedo · neto seco</text>

              <rect x="8" y="58" width="165" height="38" rx="6" fill="#161c25" stroke="#4aa8ff" strokeWidth="1.4" />
              <text x="90" y="76" fill="#4aa8ff" fontSize="8.2" fontWeight="bold" textAnchor="middle">EL BURRO · NAVIL</text>
              <text x="90" y="88" fill="#e7ecf3" fontSize="7.6" textAnchor="middle">Pesaje y cierre por lote N°</text>

              <rect x="8" y="106" width="165" height="38" rx="6" fill="#161c25" stroke="#4aa8ff" strokeWidth="1.4" />
              <text x="90" y="124" fill="#4aa8ff" fontSize="8.2" fontWeight="bold" textAnchor="middle">EL BURRO · AUTANA</text>
              <text x="90" y="136" fill="#e7ecf3" fontSize="7.6" textAnchor="middle">Centros dinámicos + externo</text>

              {/* Convergencia */}
              <path d="M 173,29 L 228,74" stroke="#ff8a00" strokeWidth="1.5" markerEnd="url(#mgg-arr-orange)" />
              <path d="M 173,77 L 228,77" stroke="#ff8a00" strokeWidth="1.5" markerEnd="url(#mgg-arr-orange)" />
              <path d="M 173,125 L 228,82" stroke="#ff8a00" strokeWidth="1.5" markerEnd="url(#mgg-arr-orange)" />

              {/* Recepción General */}
              <rect x="230" y="34" width="184" height="88" rx="8" fill="rgba(255,138,0,0.12)" stroke="#ff8a00" strokeWidth="1.7" />
              <text x="322" y="56" fill="#ffa733" fontSize="9" fontWeight="bold" textAnchor="middle">📥 RECEPCIÓN GENERAL</text>
              <text x="322" y="72" fill="#e7ecf3" fontSize="8" textAnchor="middle">Consolidado MGG + Externo</text>
              <text x="322" y="87" fill="#ffd54a" fontSize="8" fontWeight="bold" textAnchor="middle">💾 Guardar Copia (Congelada)</text>
              <text x="322" y="102" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">🔒 Cierre N° Lote (Histórico intacto)</text>

              <line x1="414" y1="62" x2="458" y2="42" stroke="#29c081" strokeWidth="1.7" markerEnd="url(#mgg-arr-green)" />
              <line x1="414" y1="92" x2="458" y2="112" stroke="#ffd54a" strokeWidth="1.7" markerEnd="url(#mgg-arr-amber)" />

              {/* Salida 1: WhatsApp */}
              <rect x="460" y="12" width="298" height="58" rx="8" fill="rgba(41,192,129,0.12)" stroke="#29c081" strokeWidth="1.6" />
              <text x="609" y="32" fill="#29c081" fontSize="8.8" fontWeight="bold" textAnchor="middle">📲 REPORTE PUNTUAL WHATSAPP</text>
              <text x="609" y="47" fill="#e7ecf3" fontSize="8" textAnchor="middle">Detalla qué creó, cerró, modificó o guardó copia</text>
              <text x="609" y="60" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Incluye usuario, hora exacta y neto seco en kg</text>

              {/* Salida 2: Fundición y Refinación */}
              <rect x="460" y="88" width="298" height="62" rx="8" fill="#161c25" stroke="#ffd54a" strokeWidth="1.6" />
              <text x="609" y="109" fill="#ffd54a" fontSize="8.8" fontWeight="bold" textAnchor="middle">🔥 FUNDICIÓN → ⚗️ REFINACIÓN → VENTAS</text>
              <text x="609" y="125" fill="#e7ecf3" fontSize="8" textAnchor="middle">Trazabilidad por colada, lingote, escoria y merma</text>
              <text x="609" y="139" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Cajas Centro de Costo llevan gastos por frente minero</text>
            </svg>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* DIAGRAMA 6: INVENTARIO MATANZA, SEDES Y TRASLADOS                     */}
      {/* ===================================================================== */}
      {coincide('ALMACEN_TRASLADOS') && (
        <section className="mgg-diagram-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '.75rem' }}>
            <div>
              <span style={{ fontSize: '.7rem', fontWeight: 700, padding: '.15rem .5rem', borderRadius: '4px', background: 'rgba(74, 168, 255, 0.14)', color: '#4aa8ff', fontFamily: 'ui-monospace, monospace' }}>
                CASO 06 · INVENTARIO Y TRASLADOS
              </span>
              <h3 style={{ margin: '.35rem 0 .15rem', fontSize: '1.05rem' }}>
                Topología Multi-Almacén (Matanza, Depósito y 5 Sedes Mineras)
              </h3>
            </div>
            <Link to="/app/salidas" className="btn btn-sm btn-ghost">Abrir Salidas / Traslados ↗</Link>
          </div>
          <div className="mgg-diagram-svg-wrap">
            <svg viewBox="0 0 760 120" style={{ width: '100%', minWidth: '640px', height: 'auto' }} fill="none">
              <DefsFlechas />
              <rect x="8" y="26" width="160" height="66" rx="8" fill="#161c25" stroke="#4aa8ff" strokeWidth="1.6" />
              <text x="88" y="48" fill="#4aa8ff" fontSize="8.8" fontWeight="bold" textAnchor="middle">🏢 MATANZA / DEPÓSITO</text>
              <text x="88" y="64" fill="#e7ecf3" fontSize="8" textAnchor="middle">Stock central y entradas OC</text>
              <text x="88" y="78" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Búsqueda global · 15/página</text>

              <line x1="168" y1="59" x2="218" y2="59" stroke="#ff8a00" strokeWidth="1.8" markerEnd="url(#mgg-arr-orange)" />

              <rect x="220" y="26" width="175" height="66" rx="8" fill="rgba(255,138,0,0.12)" stroke="#ff8a00" strokeWidth="1.6" />
              <text x="307" y="48" fill="#ffa733" fontSize="8.8" fontWeight="bold" textAnchor="middle">↘ TRASLADO EN TRÁNSITO</text>
              <text x="307" y="64" fill="#e7ecf3" fontSize="8" textAnchor="middle">Solicitado por · Guía · Chofer</text>
              <text x="307" y="78" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Vista PC y Teléfono con foto</text>

              <line x1="395" y1="59" x2="445" y2="59" stroke="#29c081" strokeWidth="1.8" markerEnd="url(#mgg-arr-green)" />

              <rect x="447" y="14" width="305" height="90" rx="8" fill="rgba(41,192,129,0.10)" stroke="#29c081" strokeWidth="1.6" />
              <text x="599" y="36" fill="#29c081" fontSize="8.8" fontWeight="bold" textAnchor="middle">🏭 RECEPCIÓN CONFIRMADA EN SEDE</text>
              <text x="599" y="54" fill="#e7ecf3" fontSize="8" textAnchor="middle">Los Pinos · El Burro · La Esperanza</text>
              <text x="599" y="69" fill="#e7ecf3" fontSize="8" textAnchor="middle">Los Pijiguaos · Parguaza</text>
              <text x="599" y="86" fill="#9aa6b5" fontSize="7.5" textAnchor="middle">Descuenta en origen y suma en sede receptora al confirmar</text>
            </svg>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* DIAGRAMA 7: COMBUSTIBLE Y FLOTA DE MAQUINARIA                         */}
      {/* ===================================================================== */}
      {coincide('COMBUSTIBLE_FLOTA') && (
        <section className="mgg-diagram-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '.75rem' }}>
            <div>
              <span style={{ fontSize: '.7rem', fontWeight: 700, padding: '.15rem .5rem', borderRadius: '4px', background: 'rgba(255, 213, 74, 0.14)', color: '#ffd54a', fontFamily: 'ui-monospace, monospace' }}>
                CASO 07 · COMBUSTIBLE Y FLOTA
              </span>
              <h3 style={{ margin: '.35rem 0 .15rem', fontSize: '1.05rem' }}>
                Expediente de Maquinaria, Bloqueo en Surtidor Móvil y Mermas de Combustible
              </h3>
            </div>
            <Link to="/app/combustible" className="btn btn-sm btn-ghost">Abrir Combustible ↗</Link>
          </div>
          <div className="mgg-diagram-steps">
            <div className="mgg-diagram-step" style={{ borderColor: 'rgba(41,192,129,0.45)' }}>
              <strong style={{ color: '#29c081', fontSize: '.8rem' }}>Equipo Operativo → Surte</strong>
              <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                Registra litros, horómetro/km y chofer responsable con cálculo automático de rendimiento.
              </p>
            </div>
            <div className="mgg-diagram-step" style={{ borderColor: 'rgba(239,79,94,0.45)' }}>
              <strong style={{ color: '#ef4f5e', fontSize: '.8rem' }}>Equipo en Taller → Bloqueado</strong>
              <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                Impide despachar combustible a unidades paradas; requiere cambiar estatus tras reparación.
              </p>
            </div>
            <div className="mgg-diagram-step" style={{ borderColor: 'rgba(255,138,0,0.45)' }}>
              <strong style={{ color: '#ffa733', fontSize: '.8rem' }}>Expediente Único</strong>
              <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                Consolida Órdenes de Servicio, Averías, Lavados, Repuestos instalados y Reporte diario WhatsApp.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* DIAGRAMA 8: TESORERÍA, TASAS SUDEBAN Y CONCILIACIÓN                   */}
      {/* ===================================================================== */}
      {coincide('TESORERIA_CONTABILIDAD') && (
        <section className="mgg-diagram-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '.75rem' }}>
            <div>
              <span style={{ fontSize: '.7rem', fontWeight: 700, padding: '.15rem .5rem', borderRadius: '4px', background: 'rgba(41, 192, 129, 0.14)', color: '#29c081', fontFamily: 'ui-monospace, monospace' }}>
                CASO 08 · TESORERÍA Y TASAS BCV/SUDEBAN
              </span>
              <h3 style={{ margin: '.35rem 0 .15rem', fontSize: '1.05rem' }}>
                Selección Automática de Tasa BCV (Feriados SUDEBAN) y Trazabilidad Contable
              </h3>
            </div>
            <Link to="/app/tesoreria" className="btn btn-sm btn-ghost">Abrir Tesorería ↗</Link>
          </div>
          <div className="mgg-diagram-steps">
            <div className="mgg-diagram-step" style={{ borderColor: 'rgba(74,168,255,0.4)' }}>
              <strong style={{ color: '#4aa8ff', fontSize: '.8rem' }}>Día Hábil Bancario</strong>
              <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                Usa directamente la tasa BCV publicada para la fecha exacta de factura o movimiento.
              </p>
            </div>
            <div className="mgg-diagram-step" style={{ borderColor: 'rgba(255,213,74,0.4)' }}>
              <strong style={{ color: '#ffd54a', fontSize: '.8rem' }}>Sábado, Domingo o Feriado SUDEBAN</strong>
              <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                El calendario oficial aplica automáticamente la tasa del siguiente día hábil bancario sin errores de cálculo.
              </p>
            </div>
            <div className="mgg-diagram-step" style={{ borderColor: 'rgba(41,192,129,0.4)' }}>
              <strong style={{ color: '#29c081', fontSize: '.8rem' }}>Contabilidad Multi-Empresa</strong>
              <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.76rem' }}>
                Cierres de período y reportes dinámicos bimoneda conectados con Tesorería, Ventas y Retenciones.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
