import { useCallback, useEffect, useRef, useState } from 'react';
import { esRetiroAlmacen, ocDe, type PedidoDelivery } from './delivery';
import { calcularMejorRuta, claveRuta, desviadoDeRuta, distanciaTxt, duracionTxt, paradasRuta,
  type ParadaRuta, type PuntoMapa, type RutaCalculada, type UbicacionesProveedores } from './deliveryRutas';
import { distanciaMetros } from './deliveryMovil';
import { maniobraSuperada, type ComandoNavegacion } from './navegacion';
import { useComandosVoz } from './useComandosVoz';
import type { PosicionGps } from './usePosicionGps';
import { gpsReciente } from './gpsNavegacion';
import { IconoAyuda } from './IconoAyuda';

export function ModoConduccion({ pedido, yo, provs, losPinos, destinoRecorrido, onRuta, onSalir, onAbrirGoogleMaps, onActualizarGps }: {
  pedido: PedidoDelivery; yo: (PuntoMapa & { precision?: number | null; t?: number }) | null;
  provs: UbicacionesProveedores; losPinos: PuntoMapa | null;
  destinoRecorrido?: ParadaRuta;
  onRuta?: (ruta: RutaCalculada | null) => void; onSalir: () => void; onAbrirGoogleMaps: () => void;
  onActualizarGps?: () => Promise<PosicionGps>;
}) {
  const [voz, setVoz] = useState(true);
  const [ruta, setRuta] = useState<RutaCalculada | null>(null);
  const [indice, setIndice] = useState(0);
  const [trabajando, setTrabajando] = useState(false);
  const [hablando, setHablando] = useState(false);
  const [estado, setEstado] = useState('Calculando ruta…');
  const [completada, setCompletada] = useState('');
  const [ultimaRealizada, setUltimaRealizada] = useState('');
  const [llegada, setLlegada] = useState(false);
  const [oculta, setOculta] = useState(document.hidden);
  const datos = useRef({ pedido, yo, provs, losPinos, destinoRecorrido, onRuta }); datos.current = { pedido, yo, provs, losPinos, destinoRecorrido, onRuta };
  const rutaRef = useRef<RutaCalculada | null>(null);
  const anterior = useRef<PuntoMapa | null>(null);
  const ocupado = useRef(false);
  const secuencia = useRef(0);
  const ultimoCalculo = useRef(0);
  const montado = useRef(true);
  const vozTimer = useRef<ReturnType<typeof setTimeout>>();
  const hablaId = useRef(0);
  const pulsacionTimer = useRef<ReturnType<typeof setTimeout>>();
  const pulsacionLarga = useRef(false);
  const pasos = ruta?.pasos ?? [];
  const paso = pasos[indice];
  const siguiente = pasos[indice + 1];
  const distancia = paso && yo ? distanciaMetros(yo, paso.punto) : null;
  const instruccion = llegada ? 'Llegaste al destino. Confirma la entrega cuando corresponda.' : paso
    ? `${distancia != null && distancia >= 35 ? `En ${distanciaTxt(distancia)}, ` : ''}${paso.instruccion}`
    : 'No hay indicaciones viales disponibles. Puedes abrir Google Maps.';
  const instruccionRef = useRef(instruccion); instruccionRef.current = instruccion;

  const hablar = useCallback((texto: string) => {
    if (!('speechSynthesis' in window)) { setEstado('La voz de indicaciones no está disponible en este navegador.'); return; }
    const id = ++hablaId.current;
    clearTimeout(vozTimer.current); window.speechSynthesis.cancel();
    setHablando(true);
    const terminar = () => { if (montado.current && hablaId.current === id) { setHablando(false); clearTimeout(vozTimer.current); } };
    const u = new SpeechSynthesisUtterance(texto); u.lang = 'es-VE'; u.rate = 1.02;
    u.onend = terminar; u.onerror = terminar;
    vozTimer.current = setTimeout(terminar, 20000);
    // La escucha se pausa en el mismo render para no reconocer nuestra propia voz.
    setTimeout(() => { if (montado.current && hablaId.current === id) window.speechSynthesis.speak(u); }, 100);
  }, []);

  const calcular = useCallback(async (forzar = false, posicion?: PuntoMapa) => {
    const d = datos.current, origen = posicion ?? d.yo;
    if (!origen) { setEstado('Activa el GPS para calcular desde tu ubicación.'); return; }
    const ps = d.destinoRecorrido ? [{ punto: origen }, d.destinoRecorrido] : paradasRuta(d.pedido, origen, d.provs, d.losPinos).slice(0, 2);
    if (ps.length < 2) { setEstado('Faltan coordenadas de la próxima parada.'); setRuta(null); rutaRef.current = null; d.onRuta?.(null); return; }
    const id = ++secuencia.current; ultimoCalculo.current = Date.now(); setTrabajando(true);
    setEstado('Calculando desde tu ubicación actual…');
    try {
      const nueva = await calcularMejorRuta(ps.map(p => p.punto), fetch, forzar);
      if (!montado.current || id !== secuencia.current) return;
      rutaRef.current = nueva; anterior.current = null;
      setIndice(nueva.pasos?.[0]?.tipo === 'depart' && nueva.pasos.length > 1 ? 1 : 0);
      setLlegada(false); setCompletada(''); setUltimaRealizada(''); setRuta(nueva); datos.current.onRuta?.(nueva);
      setEstado(nueva.fuente === 'osrm' ? 'Ruta actualizada · tiempos estimados' : 'Sin ruta vial: línea aproximada. Reintenta o abre Maps.');
    } finally { if (montado.current && id === secuencia.current) setTrabajando(false); }
  }, []);
  const objetivo = `${pedido.orden_id}:${claveRuta(destinoRecorrido ? [destinoRecorrido.punto] : paradasRuta(pedido, null, provs, losPinos).map(p => p.punto))}`;
  const tieneGps = !!yo;
  useEffect(() => { void calcular(); }, [objetivo, tieneGps, calcular]);
  useEffect(() => {
    if (!yo || trabajando || ocupado.current || !rutaRef.current || Date.now() - ultimoCalculo.current < 8000) return;
    if (rutaRef.current.fuente === 'osrm' && desviadoDeRuta(yo, rutaRef.current.linea)) void calcular(true);
  }, [yo, trabajando, calcular]);

  useEffect(() => {
    if (!yo || !paso || trabajando || (yo.precision != null && yo.precision > 50)) return;
    if (paso.tipo === 'arrive' && distanciaMetros(yo, paso.punto) <= 25) {
      if (!llegada) { setLlegada(true); setCompletada('Destino alcanzado'); setUltimaRealizada(paso.instruccion); }
    } else if (maniobraSuperada(paso, siguiente, anterior.current, yo, yo.precision ?? null)) {
      setCompletada('Maniobra completada'); setUltimaRealizada(paso.instruccion); setIndice(i => Math.min(i + 1, pasos.length - 1));
    }
    anterior.current = yo;
  }, [yo, paso, siguiente, trabajando, llegada, pasos.length]);
  useEffect(() => { if (!completada) return; const t = setTimeout(() => setCompletada(''), 1500); return () => clearTimeout(t); }, [completada]);
  useEffect(() => { if (voz && paso && !trabajando) hablar(instruccionRef.current); }, [indice, ruta, llegada, voz, trabajando, hablar]);
  useEffect(() => {
    montado.current = true;
    const visibilidad = () => setOculta(document.hidden);
    document.addEventListener('visibilitychange', visibilidad);
    return () => { montado.current = false; secuencia.current++; hablaId.current++; clearTimeout(vozTimer.current); clearTimeout(pulsacionTimer.current);
      document.removeEventListener('visibilitychange', visibilidad); window.speechSynthesis?.cancel(); };
  }, []);

  async function ejecutar(comando: ComandoNavegacion) {
    if (comando === 'maps') { onAbrirGoogleMaps(); return; }
    if (comando === 'repite') { hablar(instruccionRef.current); setEstado('Repitiendo indicación'); return; }
    if (ocupado.current || trabajando) { setEstado('Hay una actualización en curso…'); return; }
    ocupado.current = true; setTrabajando(true); setEstado('Solicitando ubicación GPS nueva…');
    try {
      const reciente = datos.current.yo;
      let pos = comando === 'recalcula' && gpsReciente(reciente) ? reciente : null;
      if (!pos) {
        if (!onActualizarGps) throw new Error('Actualización GPS no disponible en esta vista.');
        pos = await onActualizarGps();
      }
      if (!montado.current) return;
      if (comando === 'recalcula') await calcular(true, pos);
      else setEstado(`Mapa centrado en tu posición${pos.precision != null ? ` · precisión ±${Math.round(pos.precision)} m` : ''}`);
    } catch (e) { if (montado.current) setEstado(e instanceof Error ? e.message : 'No se pudo actualizar la ubicación.'); }
    finally { ocupado.current = false; if (montado.current) setTrabajando(false); }
  }
  const comandos = useComandosVoz(c => { void ejecutar(c); }, hablando || trabajando || oculta);
  function iniciarPulsacion() {
    clearTimeout(pulsacionTimer.current); pulsacionLarga.current = false;
    pulsacionTimer.current = setTimeout(() => {
      pulsacionLarga.current = true;
      hablaId.current++; window.speechSynthesis?.cancel(); setHablando(false);
      comandos.activar();
    }, 400);
  }
  function terminarPulsacion() { clearTimeout(pulsacionTimer.current); }
  const etiqueta = esRetiroAlmacen(pedido) ? pedido.codigo : ocDe(pedido);
  return <>
    <div className="dlv-drive-top" role="region" aria-label="Navegación giro a giro">
      <div className={`dlv-drive-turn ${completada ? 'dlv-drive-completada' : ''}`}>
        <div className="dlv-drive-ico" aria-hidden="true">{trabajando ? '🔄' : paso?.icono ?? '🧭'}</div>
        <div className="dlv-drive-txt"><div className="dlv-drive-dist">{trabajando ? 'Actualizando…' : llegada ? 'Llegaste' : distancia != null ? `En ${distanciaTxt(distancia)}` : 'Sin guía vial'}</div>
          <div className="dlv-drive-instr">{llegada ? 'Destino alcanzado' : paso?.instruccion ?? 'Esperando una ruta por calles'}</div>
          {!llegada && siguiente && <div className="dlv-drive-next">Luego: {siguiente.instruccion}</div>}
          {ultimaRealizada && <div className={`dlv-drive-hecho ${completada ? 'reciente' : ''}`} role="status">✓ Hecho: {ultimaRealizada}</div>}
        </div>
      </div>
      <div className="dlv-drive-estado" role="status">{estado}</div>
    </div>
    <div className="dlv-drive-bottom">
      <div className="dlv-drive-meta"><strong>{etiqueta}</strong><span>{ruta ? distanciaTxt(ruta.metros) : 'Sin ruta calculada'}</span>
        {ruta?.segundos != null && <div className="dlv-drive-tiempos" aria-label="Tiempo estimado del recorrido">
          <small>Tiempo estimado</small>
          <strong>Sin tráfico: {duracionTxt(ruta.segundos)}</strong>
          <strong>Con tráfico: {duracionTxt(ruta.segundos * 1.5)}*</strong>
          <details><summary aria-label="Información del tiempo estimado" title="Ayuda sobre el tiempo estimado"><IconoAyuda /></summary><p>*Con tráfico es un escenario orientativo de 50 % más de tiempo, no una medición de congestión. Estos tiempos de recorrido no son el tiempo transcurrido del pedido.</p></details>
        </div>}</div>
      <div className="dlv-drive-actions">
        <button type="button" className={`dlv-drive-btn ${voz ? 'on' : ''}`} aria-pressed={voz} onClick={() => { if (voz) { hablaId.current++; window.speechSynthesis?.cancel(); setHablando(false); } setVoz(v => !v); }}>🔊 Indicaciones {voz ? 'sí' : 'no'}</button>
        <button type="button" className="dlv-drive-btn salir" onClick={onSalir}>✕ Salir de navegación</button>
      </div>
      <div className="dlv-drive-comandos">
        <button type="button" className={`dlv-drive-btn dlv-drive-microfono ${comandos.activo ? 'on' : ''}`} aria-pressed={comandos.activo} disabled={!comandos.disponible}
          onPointerDown={e => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); iniciarPulsacion(); }}
          onPointerUp={terminarPulsacion} onPointerCancel={terminarPulsacion} onLostPointerCapture={terminarPulsacion}
          onKeyDown={e => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) iniciarPulsacion(); }}
          onKeyUp={terminarPulsacion} onBlur={terminarPulsacion} onContextMenu={e => e.preventDefault()}
          onClick={() => { terminarPulsacion(); if (pulsacionLarga.current) { pulsacionLarga.current = false; return; } comandos.alternar(); }}>🎙 {comandos.activo ? (comandos.escuchando ? 'Escuchando' : 'Micrófono en pausa') : 'Activar comandos'}</button>
        <div className="dlv-drive-command-buttons"><button type="button" className="dlv-drive-btn" title="Ubícame · requiere ubicación" disabled={trabajando} onClick={() => void ejecutar('ubicame')}>Ubícame <span aria-hidden="true">📍</span></button><button type="button" className="dlv-drive-btn" title="Recalcula · requiere ubicación y conexión" disabled={trabajando} onClick={() => void ejecutar('recalcula')}>Recalcula <span aria-hidden="true">📍🌐</span></button><button type="button" className="dlv-drive-btn" title="Repite la indicación en voz alta" onClick={() => void ejecutar('repite')}>Repite <span aria-hidden="true">🔊</span></button><button type="button" className="dlv-drive-btn" title="Abre Google Maps · requiere conexión" onClick={() => void ejecutar('maps')}>Maps <span aria-hidden="true">↗🌐</span></button></div>
        <small>{comandos.error || (!comandos.disponible ? 'Voz no disponible. Usa los botones.' : '')}</small>
        <details className="dlv-drive-ayuda"><summary><IconoAyuda /> Comandos</summary><dl>
          <div><dt>Ubícame 📍</dt><dd>GPS y centrarte.</dd></div>
          <div><dt>Recalcula 🌐</dt><dd>Nueva ruta a la próxima parada.</dd></div>
          <div><dt>Repite 🔊</dt><dd>Escuchar indicación.</dd></div>
          <div><dt>Maps ↗</dt><dd>Abrir Google Maps.</dd></div>
        </dl><small>🎙 Toca: encender/apagar · mantén: encender.<br />📍 Ubicación · 🌐 Conexión · 🔊 Audio.<span title="El micrófono requiere permiso y la voz puede procesarse en línea" aria-label="El micrófono requiere permiso y la voz puede procesarse en línea"> 🎙🌐</span></small></details>
      </div>
    </div>
  </>;
}
