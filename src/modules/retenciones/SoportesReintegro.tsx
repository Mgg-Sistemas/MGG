import { useEffect, useRef, useState } from 'react';

export const MAX_IMAGENES_REINTEGRO = 6;

type VistaPrevia = { archivo: File; url: string };

export function SoportesReintegro({ archivos, onChange }: { archivos: File[]; onChange: (files: File[]) => void }) {
  const [error, setError] = useState('');
  const [seleccion, setSeleccion] = useState<File | null>(null);
  const [vista, setVista] = useState<VistaPrevia | null>(null);
  const reemplazo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!seleccion) { setVista(null); return; }
    const url = URL.createObjectURL(seleccion);
    setVista({ archivo: seleccion, url });
    return () => URL.revokeObjectURL(url);
  }, [seleccion]);

  function actualizar(lista: File[], mostrar: File) {
    const fotos = lista.filter((archivo) => archivo.type.startsWith('image/'));
    const pdfs = lista.filter((archivo) => archivo.type === 'application/pdf');
    if (lista.length !== fotos.length + pdfs.length) return setError('Adjunta solo imágenes o PDF.');
    if (fotos.length > MAX_IMAGENES_REINTEGRO || pdfs.length > 1) return setError('Puedes adjuntar hasta seis imágenes y un PDF.');
    if (lista.some((archivo) => archivo.size > 10 * 1024 * 1024)) return setError('Cada archivo puede pesar hasta 10 MB.');
    setError('');
    onChange(lista);
    setSeleccion(mostrar);
  }

  return <div>
    <label>Soportes del reintegro (hasta seis imágenes y un PDF)
      <input className="input" type="file" accept="image/*,application/pdf" multiple onChange={(event) => {
        const nuevos = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = '';
        if (nuevos.length) actualizar([...archivos, ...nuevos], nuevos[0]);
      }} />
    </label>
    {error && <p role="alert">{error}</p>}
    {archivos.length > 0 && <ul>{archivos.map((archivo, indice) => <li key={indice}>
      <button type="button" className="btn btn-xs btn-ghost" aria-pressed={seleccion === archivo}
        onClick={() => setSeleccion(archivo)}>Ver {archivo.name}</button>
    </li>)}</ul>}
    {seleccion && vista?.archivo === seleccion && <div className="card" style={{ padding: '.75rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '.5rem', marginBottom: '.75rem' }}>
        <strong style={{ overflowWrap: 'anywhere' }}>{seleccion.name}</strong>
        <button type="button" className="btn btn-xs btn-ghost" onClick={() => reemplazo.current?.click()}>Reemplazar archivo</button>
        <input ref={reemplazo} type="file" accept="image/*,application/pdf" hidden onChange={(event) => {
          const nuevo = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (nuevo) actualizar(archivos.map((archivo) => archivo === seleccion ? nuevo : archivo), nuevo);
        }} />
        <button type="button" className="btn btn-xs btn-ghost" onClick={() => {
          const restantes = archivos.filter((archivo) => archivo !== seleccion);
          setError('');
          onChange(restantes);
          setSeleccion(restantes[0] ?? null);
        }}>Quitar archivo</button>
        <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSeleccion(null)}>Cerrar vista previa</button>
      </div>
      {seleccion.type.startsWith('image/')
        ? <img src={vista.url} alt={seleccion.name} style={{ display: 'block', maxWidth: '100%', maxHeight: '26rem' }} />
        : <iframe src={vista.url} title={seleccion.name} style={{ width: '100%', height: '26rem', border: 0 }} />}
    </div>}
  </div>;
}
