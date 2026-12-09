/* ============================================================
   MGG · Delivery · Simulador aislado (/demo/delivery)
   Solo disponible en desarrollo (import.meta.env.DEV).
   No escribe en Supabase, no envía WhatsApp ni push reales:
   usa OSRM real en Puerto Ordaz para probar mejor ruta,
   modo conducción giro a giro, voz y recálculo por desvío.
   ============================================================ */
import { useEffect, useMemo, useState } from 'react';
import type { PedidoDelivery } from './delivery';
import {
  calcularMejorRuta, distanciaTxt, duracionTxt, paradasRuta, type PuntoMapa, type RutaCalculada,
  type UbicacionesProveedores,
} from './deliveryRutas';
import { MapaMotorizado } from './MapaMotorizado';
import { ModoConduccion } from './ModoConduccion';
import './deliveryMovil.css';

const ORIGEN_DEMO: PuntoMapa = { lat: 8.2965, lng: -62.7412 }; // Alta Vista, Puerto Ordaz
const PROVEEDOR_DEMO: PuntoMapa = { lat: 8.2872, lng: -62.7285 }; // Unare / Zona Industrial
const LOS_PINOS_DEMO: PuntoMapa = { lat: 8.2698, lng: -62.7580 }; // Almacén Los Pinos

const PROVS_DEMO: UbicacionesProveedores = new Map([['prov-demo', PROVEEDOR_DEMO]]);

const PEDIDO_DEMO: PedidoDelivery = {
  orden_id: 'demo-orden-1',
  tipo: 'oc',
  oc_codigo: 'OC-DEMO-001',
  codigo: 'SP-DEMO-001',
  total: 120,
  moneda: 'USD',
  urgente: true,
  pagada_en: new Date().toISOString(),
  items: [{ nombre: 'Repuestos demo', cantidad: 2, unidad: 'und' }],
  notas: 'Simulación local sin impacto en la base de datos.',
  motivo: null,
  finalidad: 'Prueba de navegación',
  almacen_destino: 'General',
  sede_entrega: 'los_pinos',
  proveedor_id: 'prov-demo',
  proveedor_nombre: 'Ferretería Demo Unare',
  proveedor_telefono: null,
  proveedor_direccion: 'Zona Industrial Unare, Puerto Ordaz',
  proveedor_contacto: null,
  analista_email: null,
  analista_nombre: 'Analista Demo',
  analista_telefono: null,
  pedido_id: 'demo-pedido-1',
  estado: 'aceptado',
  repartidor_id: 'demo-driver',
  repartidor_nombre: 'Conductor Demo',
  aceptado_en: new Date().toISOString(),
  en_ruta_en: null,
  entregado_en: null,
  cancelado_en: null,
  motivo_cancel: null,
  detalle_cancel: null,
  almacen_entrega: 'Los Pinos',
  nota_entrega: null,
  fotos_recibo: [],
  fotos_entrega: [],
  fotos_factura: [],
  historial: [],
  es_mio: true,
  origen: 'compra',
  vehiculo_id: 'demo-veh-1',
  vehiculo_etiqueta: 'Moto Demo 1',
  vehiculo_placa: 'DEMO-01',
  vehiculo_icono: '🏍',
  vehiculo_color: '#ff8a00',
  tipo_vehiculo_nombre: 'Moto',
};

export function DeliveryDemoView() {
  const [yo, setYo] = useState<PuntoMapa>(ORIGEN_DEMO);
  const [recogido, setRecogido] = useState(false);
  const [modoConduccion, setModoConduccion] = useState(false);
  const [rutaCalc, setRutaCalc] = useState<RutaCalculada | null>(null);
  const [rutaConduccion, setRutaConduccion] = useState<RutaCalculada | null>(null);
  const [pasoSim, setPasoSim] = useState(0);

  const pedido = useMemo<PedidoDelivery>(() => ({
    ...PEDIDO_DEMO,
    estado: recogido ? 'en_ruta' : 'aceptado',
    fotos_recibo: recogido ? [{ path: 'demo/recibo.jpg', filename: 'recibo.jpg' }] : [],
  }), [recogido]);

  const paradas = useMemo(() => paradasRuta(pedido, yo, PROVS_DEMO, LOS_PINOS_DEMO), [pedido, yo]);

  useEffect(() => {
    if (paradas.length < 2) return;
    let vivo = true;
    void calcularMejorRuta(paradas.map((p) => p.punto)).then((r) => {
      if (!vivo) return;
      if (r.fuente === 'recta' && !r.pasos?.length) {
        const dest = paradas[paradas.length - 1];
        setRutaCalc({
          ...r,
          segundos: Math.max(120, Math.round(r.metros / 9)),
          resumenVia: 'Av. Guayana (simulada)',
          pasos: [
            { icono: '🚀', instruccion: 'Sal por Av. Las Américas', calle: 'Av. Las Américas', distanciaM: 350, duracionS: 40, punto: yo, tipo: 'depart' },
            { icono: '➡️', instruccion: 'Gira a la derecha hacia Av. Guayana', calle: 'Av. Guayana', distanciaM: Math.round(r.metros * 0.6), duracionS: 90, punto: { lat: (yo.lat + dest.punto.lat) / 2, lng: (yo.lng + dest.punto.lng) / 2 }, tipo: 'turn', giro: 'right' },
            { icono: '🏁', instruccion: `Llegaste a ${dest.nombre}`, calle: dest.nombre, distanciaM: 0, duracionS: 0, punto: dest.punto, tipo: 'arrive' },
          ],
        });
      } else {
        setRutaCalc(r);
      }
    });
    return () => { vivo = false; };
  }, [paradas, yo]);

  const rutaActiva = modoConduccion && rutaConduccion ? rutaConduccion : rutaCalc;
  const linea = rutaActiva?.linea ?? [];

  function avanzarSimulacion() {
    if (linea.length < 2) return;
    const siguienteIdx = Math.min(linea.length - 1, pasoSim + Math.max(1, Math.floor(linea.length / 8)));
    setPasoSim(siguienteIdx);
    const [lat, lng] = linea[siguienteIdx];
    setYo({ lat, lng });
  }

  function simularDesvio() {
    setYo((prev) => ({ lat: prev.lat + 0.0025, lng: prev.lng + 0.0025 }));
  }

  function reiniciar() {
    setPasoSim(0);
    setRecogido(false);
    setYo(ORIGEN_DEMO);
  }

  return (
    <div className="dlv-app-viewport">
      <div className="dlv-map-stage">
        <MapaMotorizado
          yo={yo}
          destinos={[{
            clave: 'demo',
            nombre: recogido ? 'Almacén Los Pinos' : 'Ferretería Demo Unare',
            punto: recogido ? LOS_PINOS_DEMO : PROVEEDOR_DEMO,
            metros: rutaActiva?.metros ?? null,
            cercano: true,
          }]}
          losPinos={LOS_PINOS_DEMO}
          ruta={rutaActiva ? { clave: 'demo', ruta: rutaActiva, paradas } : null}
          iconoVehiculo="🏍"
        />
      </div>

      <header className="dlv-topbar-glass">
        <div className="dlv-conductor-mini">
          <div className="dlv-avatar-mini" aria-hidden>🧪</div>
          <div className="dlv-conductor-textos">
            <span className="dlv-conductor-nombre">Modo Simulador Delivery</span>
            <span className="dlv-conductor-flota">Aislado · 0 cambios en BD</span>
          </div>
        </div>
        <div className="dlv-topbar-pills">
          <button type="button" className="dlv-btn-icon-top" onClick={avanzarSimulacion} title="Avanzar GPS simulado">▶</button>
          <button type="button" className="dlv-btn-icon-top" onClick={simularDesvio} title="Simular desvío de ruta">⚡</button>
          <button type="button" className="dlv-btn-icon-top" onClick={reiniciar} title="Reiniciar simulación">🔄</button>
        </div>
      </header>

      {modoConduccion ? (
        <ModoConduccion
          pedido={pedido}
          yo={yo}
          provs={PROVS_DEMO}
          losPinos={LOS_PINOS_DEMO}
          onRuta={setRutaConduccion}
          onSalir={() => { setModoConduccion(false); setRutaConduccion(null); }}
          onAbrirGoogleMaps={() => window.open(`https://www.google.com/maps/dir/?api=1&origin=${yo.lat},${yo.lng}&destination=${(recogido ? LOS_PINOS_DEMO : PROVEEDOR_DEMO).lat},${(recogido ? LOS_PINOS_DEMO : PROVEEDOR_DEMO).lng}&travelmode=driving`, '_blank', 'noopener,noreferrer')}
        />
      ) : (
        <div className="dlv-bottom-sheet snap-mid">
          <div className="dlv-sheet-body" style={{ display: 'flex', flexDirection: 'column', gap: '.7rem', paddingTop: '.8rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem' }}>
              <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--primary-2)' }}>OC-DEMO-001</strong>
              <span className="badge info">{recogido ? 'Fase 2: Retorno a Los Pinos' : 'Fase 1: Hacia Proveedor'}</span>
            </div>

            {rutaActiva && (
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.6rem',
                padding: '.6rem .75rem', borderRadius: 12,
                background: 'color-mix(in srgb, var(--primary) 12%, transparent)',
                border: '1px solid color-mix(in srgb, var(--primary) 40%, transparent)',
              }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '.74rem', fontWeight: 800, color: 'var(--primary-2)' }}>
                    ✨ Mejor ruta sugerida {rutaActiva.alternativasEvaluadas ? `(${rutaActiva.alternativasEvaluadas} opciones)` : ''}
                  </div>
                  <div style={{ fontSize: '.78rem', color: 'var(--text)' }}>
                    {distanciaTxt(rutaActiva.metros)} {duracionTxt(rutaActiva.segundos)}
                    {rutaActiva.resumenVia ? ` · Vía ${rutaActiva.resumenVia}` : ''}
                  </div>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setModoConduccion(true)}>
                  🧭 Seguir ruta
                </button>
              </div>
            )}

            <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={avanzarSimulacion}>▶ Avanzar GPS</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={simularDesvio}>⚡ Simular desvío</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRecogido((r) => !r); setPasoSim(0); }}>
                {recogido ? '↩ Volver a Fase 1' : '📦 Simular recogida'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={reiniciar}>🔄 Reiniciar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
