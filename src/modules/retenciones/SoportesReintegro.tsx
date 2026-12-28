import { useEffect, useState } from 'react';

export const MAX_IMAGENES_REINTEGRO = 6;

export function SoportesReintegro({ archivos, onChange }: { archivos: File[]; onChange: (files: File[]) => void }) {
  const [error, setError] = useState('');
  const [seleccion, setSeleccion] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!seleccion) { setUrl(''); return; }
    const objectUrl = URL.createObjectURL(seleccion);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [seleccion]);

  function agregar(nuevos: File[]) {
    const lista = [...archivos, ...nuevos];
    const fotos = lista.filter((archivo) => archivo.type.startsWith('image/'));
    const pdfs = lista.filter((archivo) => archivo.type === 'application/pdf');
    if (lista.length !== fotos.length + pdfs.length) return setError('Adjunta solo imágenes o PDF.');
    if (fotos.length > MAX_IMAGENES_REINTEGRO || pdfs.length > 1) return setError('Puedes adjuntar hasta seis imágenes y un PDF.');
    if (lista.some((archivo) => archivo.size > 10 * 1024 * 1024)) return setError('Cada archivo puede pesar hasta 10 MB.');
    setError('');
    onChange(lista);
  }

  return <div>
    <label>Soportes del reintegro (hasta seis imágenes y un PDF)
      <input className="input" type="file" accept="image/*,application/pdf" multiple onChange={(event) => {
        agregar(Array.from(event.currentTarget.files ?? []));
        event.currentTarget.value = '';
      }} />
    </label>
    {error && <p role="alert">{error}</p>}
    {archivos.length > 0 && <ul>{archivos.map((archivo, indice) => <li key={indice}>
      <span>{archivo.name} </span>
      <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSeleccion(archivo)}>Vista previa</button>
      <button type="button" className="btn btn-xs btn-ghost" onClick={() => {
        if (seleccion === archivo) setSeleccion(null);
        setError('');
        onChange(archivos.filter((_, posicion) => posicion !== indice));
      }}>Quitar</button>
    </li>)}</ul>}
    {seleccion && url && <div>
      <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSeleccion(null)}>Cerrar vista previa</button>
      {seleccion.type.startsWith('image/')
        ? <img src={url} alt={seleccion.name} style={{ display: 'block', maxWidth: '100%', maxHeight: '26rem' }} />
        : <iframe src={url} title={seleccion.name} style={{ width: '100%', height: '26rem', border: 0 }} />}
    </div>}
  </div>;
}
