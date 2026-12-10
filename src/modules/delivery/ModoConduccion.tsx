import { useCallback, useEffect, useRef, useState } from 'react';
import { esRetiroAlmacen, ocDe, type PedidoDelivery } from './delivery';
import { calcularMejorRuta, claveRuta, desviadoDeRuta, distanciaTxt, duracionTxt, paradasRuta,
  type PuntoMapa, type RutaCalculada, type UbicacionesProveedores } from './deliveryRutas';
import { distanciaMetros } from './deliveryMovil';
import { maniobraSuperada, type ComandoNavegacion } from './navegacion';
import { useComandosVoz } from './useComandosVoz';
import type { PosicionGps } from './usePosicionGps';

export function ModoConduccion({ pedido, yo, provs, losPinos, onRuta, onSalir, onAbrirGoogleMaps, onActualizarGps }: {
  pedido: PedidoDelivery; yo: (PuntoMapa & { precision?: number | null }) | null;
  provs: UbicacionesProveedores; losPinos: PuntoMapa | null;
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
  const [llegada, setLlegada] = useState(false);
  const [oculta, setOculta] = useState(document.hidden);
  const datos = useRef({ pedido, yo, provs, losPinos, onRuta }); datos.current = { pedido, yo, provs, losPinos, onRuta };
  const rutaRef = useRef<RutaCalculada | null>(null);
  const anterior = useRef<PuntoMapa | null>(null);
  const ocupado = useRef(false);
  const secuencia = useRef(0);
  const ultimoCalculo = useRef(0);
  const montado = useRef(true);
  const vozTimer = useRef<ReturnType<typeof setTimeout>>();
  const hablaId = useRef(0);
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
    const ps = paradasRuta(d.pedido, origen, d.provs, d.losPinos).slice(0, 2);
    if (ps.length < 2) { setEstado('Faltan coordenadas de la próxima parada.'); setRuta(null); rutaRef.current = null; d.onRuta?.(null); return; }
    const id = ++secuencia.current; ultimoCalculo.current = Date.now(); setTrabajando(true);
    setEstado('Calculando desde tu ubicación actual…');
    try {
      const nueva = await calcularMejorRuta(ps.map(p => p.punto), fetch, forzar);
      if (!montado.current || id !== secuencia.current) return;
      rutaRef.current = nueva; anterior.current = null;
      setIndice(nueva.pasos?.[0]?.tipo === 'depart' && nueva.pasos.length > 1 ? 1 : 0);
      setLlegada(false); setCompletada(''); setRuta(nueva); datos.current.onRuta?.(nueva);
      setEstado(nueva.fuente === 'osrm' ? 'Ruta actualizada · tiempos estimados' : 'Sin ruta vial: línea aproximada. Reintenta o abre Maps.');
    } finally { if (montado.current && id === secuencia.current) setTrabajando(false); }
  }, []);
  const objetivo = `${pedido.orden_id}:${claveRuta(paradasRuta(pedido, null, provs, losPinos).map(p => p.punto))}`;
  const tieneGps = !!yo;
  useEffect(() => { void calcular(); }, [objetivo, tieneGps, calcular]);
  useEffect(() => {
    if (!yo || trabajando || !rutaRef.current || Date.now() - ultimoCalculo.current < 8000) return;
    if (rutaRef.current.fuente === 'osrm' && desviadoDeRuta(yo, rutaRef.current.linea)) void calcular(true);
  }, [yo, trabajando, calcular]);

  useEffect(() => {
    if (!yo || !paso || trabajando || (yo.precision != null && yo.precision > 50)) return;
    if (paso.tipo === 'arrive' && distanciaMetros(yo, paso.punto) <= 25) {
      if (!llegada) { setLlegada(true); setCompletada('Destino alcanzado'); }
    } else if (maniobraSuperada(paso, siguiente, anterior.current, yo, yo.precision ?? null)) {
      setCompletada('Maniobra completada'); setIndice(i => Math.min(i + 1, pasos.length - 1));
    }
    anterior.current = yo;
  }, [yo, paso, siguiente, trabajando, llegada, pasos.length]);
  useEffect(() => { if (!completada) return; const t = setTimeout(() => setCompletada(''), 1500); return () => clearTimeout(t); }, [completada]);
  useEffect(() => { if (voz && paso && !trabajando) hablar(instruccionRef.current); }, [indice, ruta, llegada, voz, trabajando, hablar]);
  useEffect(() => {
    montado.current = true;
    const visibilidad = () => setOculta(document.hidden);
    document.addEventListener('visibilitychange', visibilidad);
    return () => { montado.current = false; secuencia.current++; hablaId.current++; clearTimeout(vozTimer.current);
      document.removeEventListener('visibilitychange', visibilidad); window.speechSynthesis?.cancel(); };
  }, []);

  async function ejecutar(comando: ComandoNavegacion) {
    if (comando === 'repite') { hablar(instruccionRef.current); setEstado('Repitiendo indicación'); return; }
    if (ocupado.current || trabajando) return;
    ocupado.current = true; setTrabajando(true); setEstado('Solicitando ubicación GPS nueva…');
    try {
      if (!onActualizarGps) throw new Error('Actualización GPS no disponible en esta vista de demostración.');
      const pos = await onActualizarGps();
      if (!montado.current) return;
      if (comando === 'recalcula') await calcular(true, pos);
      else setEstado(`Ubicación actualizada${pos.precision != null ? ` · precisión ±${Math.round(pos.precision)} m` : ''}`);
    } catch (e) { if (montado.current) setEstado(e instanceof Error ? e.message : 'No se pudo actualizar la ubicación.'); }
    finally { ocupado.current = false; if (montado.current) setTrabajando(false); }
  }
  const comandos = useComandosVoz(c => { void ejecutar(c); }, hablando || trabajando || oculta);
  const etiqueta = esRetiroAlmacen(pedido) ? pedido.codigo : ocDe(pedido);
  return <>
    <div className="dlv-drive-top" role="region" aria-label="Navegación giro a giro">
      <div className={`dlv-drive-turn ${completada ? 'dlv-drive-completada' : ''}`}>
        <div className="dlv-drive-ico" aria-hidden="true">{completada ? '✓' : trabajando ? '🔄' : paso?.icono ?? '🧭'}</div>
        <div className="dlv-drive-txt"><div className="dlv-drive-dist">{completada || (trabajando ? 'Actualizando…' : llegada ? 'Llegaste' : distancia != null ? `En ${distanciaTxt(distancia)}` : 'Sin guía vial')}</div>
          <div className="dlv-drive-instr">{completada ? (llegada ? 'Confirma la entrega cuando corresponda' : 'Continuamos con la siguiente indicación') : llegada ? 'Destino alcanzado' : paso?.instruccion ?? 'Esperando una ruta por calles'}</div>
          <div className="dlv-drive-next">{siguiente ? `Luego: ${siguiente.instruccion}` : etiqueta}</div></div>
      </div>
      <div className="dlv-drive-estado" role="status">{estado}</div>
    </div>
    <div className="dlv-drive-bottom">
      <div className="dlv-drive-meta"><strong>{etiqueta}</strong><span>{ruta ? distanciaTxt(ruta.metros) : 'Sin ruta calculada'}</span>
        {ruta?.segundos != null && <div className="dlv-drive-tiempos" aria-label="Tiempo estimado del recorrido">
          <small>Tiempo estimado</small>
          <strong>Sin tráfico: {duracionTxt(ruta.segundos)}</strong>
          <strong>Con tráfico: {duracionTxt(ruta.segundos * 1.5)}*</strong>
          <details><summary aria-label="Información del tiempo estimado">ⓘ</summary><p>*Con tráfico es un escenario orientativo de 50 % más de tiempo, no una medición de congestión. Estos tiempos de recorrido no son el tiempo transcurrido del pedido.</p></details>
        </div>}</div>
      <div className="dlv-drive-actions">
        <button type="button" className={`dlv-drive-btn ${voz ? 'on' : ''}`} aria-pressed={voz} onClick={() => { if (voz) { hablaId.current++; window.speechSynthesis?.cancel(); setHablando(false); } setVoz(v => !v); }}>🔊 Indicaciones {voz ? 'sí' : 'no'}</button>
        <button type="button" className="dlv-drive-btn salir" onClick={onSalir}>✕ Salir</button>
      </div>
      <div className="dlv-drive-comandos">
        <button type="button" className={`dlv-drive-btn ${comandos.activo ? 'on' : ''}`} aria-pressed={comandos.activo} disabled={!comandos.disponible} onClick={comandos.alternar}>🎙 {comandos.activo ? (comandos.escuchando ? 'Escuchando' : 'Micrófono en pausa') : 'Activar comandos'}</button>
        <div className="dlv-drive-command-buttons"><button type="button" className="dlv-drive-btn" disabled={trabajando} onClick={() => void ejecutar('actualiza')}>Actualiza</button><button type="button" className="dlv-drive-btn" disabled={trabajando} onClick={() => void ejecutar('recalcula')}>Recalcula</button><button type="button" className="dlv-drive-btn" onClick={() => void ejecutar('repite')}>Repite</button><button type="button" className="dlv-drive-btn" onClick={onAbrirGoogleMaps}>Maps ↗</button></div>
        <small>{comandos.error || (!comandos.disponible ? 'Este navegador no admite comandos de voz. Usa los botones.' : comandos.activo ? 'Di “Actualiza”, “Recalcula” o “Repite”.' : 'Opcional: requiere permiso de micrófono. El navegador puede procesar la voz en línea.')}</small>
      </div>
    </div>
  </>;
}
