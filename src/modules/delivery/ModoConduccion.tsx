/* ============================================================
   MGG · Delivery · Modo Conducción / Navegación giro a giro
   HUD simplificado sobre el mapa en vivo con:
     · Instrucciones giro a giro (OSRM steps=true)
     · Voz de navegación (Web Speech API, silenciable)
     · Recálculo automático al desviarse de la ruta (> 65 m)
     · Respaldo directo a Google Maps
   ============================================================ */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ALMACEN_RETIRO, esRetiroAlmacen, ocDe, type PedidoDelivery } from './delivery';
import {
  calcularMejorRuta, desviadoDeRuta, distanciaTxt, duracionTxt, paradasRuta, pasoActivo,
  type PuntoMapa, type RutaCalculada, type UbicacionesProveedores,
} from './deliveryRutas';

function hablar(texto: string, habilitado: boolean) {
  if (!habilitado || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = 'es-VE';
    u.rate = 1.02;
    window.speechSynthesis.speak(u);
  } catch {
    /* síntesis no disponible */
  }
}

export function ModoConduccion({
  pedido,
  yo,
  provs,
  losPinos,
  onRuta,
  onSalir,
  onAbrirGoogleMaps,
}: {
  pedido: PedidoDelivery;
  yo: PuntoMapa | null;
  provs: UbicacionesProveedores;
  losPinos: PuntoMapa | null;
  onRuta?: (ruta: RutaCalculada | null) => void;
  onSalir: () => void;
  onAbrirGoogleMaps: () => void;
}) {
  const [voz, setVoz] = useState(true);
  const [ruta, setRuta] = useState<RutaCalculada | null>(null);
  const [recalculando, setRecalculando] = useState(false);
  const ultimoRecalculo = useRef(0);
  const ultimoPasoHablado = useRef<string>('');
  const origenRuta = useRef<PuntoMapa | null>(null);

  const paradas = useMemo(
    () => paradasRuta(pedido, yo ?? origenRuta.current, provs, losPinos),
    [pedido, yo, provs, losPinos],
  );
  const destino = paradas.find((p) => p.tipo !== 'yo') ?? null;

  // Calcula o recalcula cuando cambia la parada o el conductor se desvía de la traza
  useEffect(() => {
    if (paradas.length < 2) {
      setRuta(null);
      onRuta?.(null);
      return;
    }
    const ahora = Date.now();
    const desvio = ruta && yo ? desviadoDeRuta(yo, ruta.linea) : false;
    const primeraVez = !ruta;
    if (!primeraVez && !desvio) return;
    if (desvio && ahora - ultimoRecalculo.current < 8_000) return;

    ultimoRecalculo.current = ahora;
    if (yo) origenRuta.current = yo;
    if (desvio) {
      setRecalculando(true);
      hablar('Recalculando ruta', voz);
    }

    let vivo = true;
    void calcularMejorRuta(paradas.map((p) => p.punto))
      .then((r) => {
        if (!vivo) return;
        setRuta(r);
        onRuta?.(r);
      })
      .finally(() => {
        if (vivo) setRecalculando(false);
      });
    return () => { vivo = false; };
  }, [paradas, ruta, yo, voz, onRuta]);

  // Limpia la voz al salir del modo conducción
  useEffect(() => () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { /* noop */ }
    }
  }, []);

  const paso = useMemo(() => pasoActivo(ruta?.pasos, yo), [ruta?.pasos, yo]);

  // Guía por voz cuando cambia el paso activo
  useEffect(() => {
    if (!paso) return;
    const clave = `${paso.indice}:${paso.actual.instruccion}`;
    if (ultimoPasoHablado.current === clave) return;
    ultimoPasoHablado.current = clave;
    const dist = paso.metrosHastaManiobra;
    const frase = dist != null && dist >= 45
      ? `En ${distanciaTxt(dist)}, ${paso.actual.instruccion}`
      : paso.actual.instruccion;
    hablar(frase, voz);
  }, [paso, voz]);

  const etiquetaPedido = esRetiroAlmacen(pedido) ? pedido.codigo : ocDe(pedido);
  const nombreDestino = destino?.nombre ?? (esRetiroAlmacen(pedido) ? ALMACEN_RETIRO : (pedido.proveedor_nombre ?? 'Destino'));

  return (
    <>
      {/* Banner superior giro a giro de alto contraste */}
      <div className="dlv-drive-top" role="region" aria-label="Navegación giro a giro">
        <div className="dlv-drive-turn">
          <div className="dlv-drive-ico" aria-hidden="true">
            {recalculando ? '🔄' : (paso?.actual.icono ?? '🧭')}
          </div>
          <div className="dlv-drive-txt">
            <div className="dlv-drive-dist">
              {recalculando
                ? 'Recalculando ruta…'
                : paso?.metrosHastaManiobra != null
                ? `En ${distanciaTxt(paso.metrosHastaManiobra)}`
                : (ruta ? distanciaTxt(ruta.metros) : 'Calculando…')}
            </div>
            <div className="dlv-drive-instr">
              {paso ? paso.actual.instruccion : `Hacia ${nombreDestino}`}
            </div>
            {paso?.siguiente && (
              <div className="dlv-drive-next">
                Luego: {paso.siguiente.icono} {paso.siguiente.instruccion}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Barra inferior simplificada para conducción */}
      <div className="dlv-drive-bottom">
        <div className="dlv-drive-meta">
          <strong style={{ fontFamily: 'var(--font-mono)' }}>{etiquetaPedido}</strong>
          <span>
            {ruta ? `${distanciaTxt(ruta.metros)} ${duracionTxt(ruta.segundos)}${ruta.resumenVia ? ` · Vía ${ruta.resumenVia}` : ''}` : nombreDestino}
          </span>
        </div>
        <div className="dlv-drive-actions">
          <button
            type="button"
            className={`dlv-drive-btn ${voz ? 'on' : ''}`}
            onClick={() => setVoz((v) => !v)}
            title={voz ? 'Silenciar voz' : 'Activar voz'}
          >
            {voz ? '🔊 Voz' : '🔇 Silencio'}
          </button>
          <button
            type="button"
            className="dlv-drive-btn"
            onClick={onAbrirGoogleMaps}
            title="Abrir en Google Maps"
          >
            🗺 Maps
          </button>
          <button
            type="button"
            className="dlv-drive-btn salir"
            onClick={onSalir}
          >
            ✕ Salir
          </button>
        </div>
      </div>
    </>
  );
}
