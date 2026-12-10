import { useEffect, useRef, useState } from 'react';
import { interpretarComando, type ComandoNavegacion } from './navegacion';
interface Reconocimiento {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null; onstart: (() => void) | null;
  start(): void; abort(): void;
}
type ConstructorVoz = new () => Reconocimiento;
function motor(): ConstructorVoz | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as Window & { SpeechRecognition?: ConstructorVoz; webkitSpeechRecognition?: ConstructorVoz };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}
export function useComandosVoz(ejecutar: (c: ComandoNavegacion) => void, pausado: boolean) {
  const [activo, setActivo] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accion = useRef(ejecutar); accion.current = ejecutar;
  const disponible = !!motor();
  const ultimo = useRef({ comando: '', t: 0 });
  useEffect(() => {
    if (!activo || pausado) { setEscuchando(false); return; }
    const Motor = motor();
    if (!Motor) return;
    const r = new Motor();
    let vivo = true, fallos = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    r.lang = 'es-VE'; r.continuous = true; r.interimResults = false;
    const iniciar = () => { if (!vivo) return; try { r.start(); } catch { setError('No se pudo iniciar el micrófono. Actívalo de nuevo.'); setActivo(false); } };
    r.onstart = () => { if (vivo) { setEscuchando(true); setError(null); } };
    r.onresult = e => {
      if (!vivo) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (!e.results[i].isFinal) continue;
        const c = interpretarComando(e.results[i][0].transcript);
        if (!c) { setError('Di “Ubícame”, “Recalcula”, “Repite” o “Maps”.'); continue; }
        if (ultimo.current.comando === c && Date.now() - ultimo.current.t < 1500) continue;
        ultimo.current = { comando: c, t: Date.now() }; fallos = 0; setError(null); accion.current(c);
      }
    };
    r.onerror = e => {
      if (!vivo || e.error === 'aborted') return;
      if (e.error === 'no-speech') return;
      fallos++;
      if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error) || fallos >= 3) {
        setError('Micrófono no disponible o sin permiso. Puedes usar los botones.'); setActivo(false);
      } else setError('Se interrumpió la escucha. Reconectando…');
    };
    r.onend = () => { if (vivo) { setEscuchando(false); timer = setTimeout(iniciar, 700); } };
    iniciar();
    return () => { vivo = false; clearTimeout(timer); r.onend = null; r.onresult = null; r.onerror = null; r.onstart = null; r.abort(); };
  }, [activo, pausado]);
  return { activo, escuchando, disponible, error,
    activar: () => { setError(null); setActivo(true); },
    alternar: () => { setError(null); setActivo(v => !v); } };
}
