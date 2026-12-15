import { useEffect, useRef, useState } from 'react';

/* ============================================================
   Detección de despliegue real sin exponer `version.json` público.
   Compara el hash del script principal (`assets/index-*.js`) en el
   HTML servido contra el script cargado en la pestaña actual.
   ============================================================ */

const POLL_MS = 60_000; // un chequeo por minuto

function extraerBundleDeHtml(html: string): string | null {
  const m = html.match(/src=["']([^"']*\/assets\/index-[^"']+\.js)["']/i);
  return m?.[1] ?? null;
}

function bundleActualEnDom(): string | null {
  const el = document.querySelector<HTMLScriptElement>('script[type="module"][src*="assets/index-"]');
  return el?.getAttribute('src') ?? null;
}

export function useVersionCheck(): { hayActualizacion: boolean } {
  const [hayActualizacion, setHay] = useState(false);
  const baseline = useRef<string | null>(null);
  const detectado = useRef(false);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    baseline.current = bundleActualEnDom();
    let timer: number | undefined;

    async function chequear() {
      if (detectado.current) return;
      try {
        const url = `${import.meta.env.BASE_URL}?_vc=${Date.now()}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return;
        const html = await res.text();
        const remoto = extraerBundleDeHtml(html);
        if (!remoto) return;
        if (!baseline.current) {
          baseline.current = remoto;
          return;
        }
        if (remoto !== baseline.current) {
          detectado.current = true;
          setHay(true);
        }
      } catch {
        /* offline: se reintenta en el próximo ciclo */
      }
    }

    function loop() {
      void chequear();
      timer = window.setTimeout(loop, POLL_MS);
    }

    const onFocus = () => { if (!detectado.current) void chequear(); };
    window.addEventListener('focus', onFocus);
    loop();

    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  return { hayActualizacion };
}
