import { useEffect, useState } from 'react';
import { obtenerActa, subirFotosActa } from './actas.repository';
import { leerActaWord, resolverActaWord, type ActaWord } from './importarActaWord';
import { Modal } from '@/shared/ui/Modal';
import { supabase } from '@/shared/lib/supabase';
import type { Empresa } from '@/modules/administracion/admin.repository';
import { plantillaAsignaciones, revisarAsignaciones } from './importarAsignaciones';

type Props = {
  empresa: Empresa | null; empresas: Empresa[]; personal: { id: string; nombre: string; apellido?: string | null; cedula?: string | null }[];
  actasExistentes: { empresa_clave?: string | null; numero: string }[]; onClose: () => void; onChanged: () => void;
};

export function ImportarAsignacionesModal({ empresa, empresas, personal, actasExistentes, onClose, onChanged }: Props) {
  const [revision, setRevision] = useState<ReturnType<typeof revisarAsignaciones> | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState('');
  const [word, setWord] = useState<{ borrador: ActaWord; anexos: File[] } | null>(null);
  const [pendiente, setPendiente] = useState<{ id: string; archivos: File[] } | null>(null);
  const revisionWord = word ? resolverActaWord(word.borrador, empresas, personal, actasExistentes) : null;


  function descargar() {
    const url = URL.createObjectURL(new Blob([plantillaAsignaciones()], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla-asignaciones.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function revisar(file: File) {
    setError(''); setResultado(''); setRevision(null); setWord(null);
    if (!/\.(csv|xlsx|xls|docx)$/i.test(file.name) || file.size > 10 * 1024 * 1024) {
      setError('Selecciona Word (.docx), CSV o Excel de hasta 10 MB.');
      return;
    }
    setLeyendo(true);
    try {
      if (/\.docx$/i.test(file.name)) {
        setWord(await leerActaWord(file));
        return;
      }
      if (!empresa?.activa) throw new Error('Selecciona una empresa activa en Asignaciones para importar un CSV o Excel.');
      const numeros = actasExistentes.filter((a) => a.empresa_clave === empresa.clave).map((a) => a.numero);
      const xlsx = await import('xlsx-js-style');
      const libro = /\.csv$/i.test(file.name)
        ? xlsx.read(await file.text(), { type: 'string', raw: true })
        : xlsx.read(await file.arrayBuffer(), { type: 'array', dateNF: 'yyyy-mm-dd' });
      const hoja = libro.Sheets[libro.SheetNames[0]];
      if (!hoja) throw new Error('El archivo está vacío.');
      const tabla = xlsx.utils.sheet_to_json<string[]>(hoja, { header: 1, raw: false, defval: '' });
      setRevision(revisarAsignaciones(tabla, empresa.clave, personal, numeros));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
    } finally { setLeyendo(false); }
  }

  async function importar() {
    if (!revision || revision.problemas.length || guardando || !empresa?.activa) return;
    setGuardando(true);
    setError('');
    let guardadas = 0;
    const fallidas = [];
    const errores = [];
    try {
      for (const acta of revision.actas) {
        const { trabajador, ...p } = acta;
        try {
          const { error: e } = await supabase.rpc('asignaciones_importar_acta', { p });
          if (e) throw new Error(e.code === '23505' ? 'El acta ya existe en esta empresa.' : e.message);
          guardadas++;
        } catch (e) {
          fallidas.push(acta);
          errores.push(`${acta.numero} · ${trabajador}: ${e instanceof Error ? e.message : 'No se pudo importar'}`);
        }
      }
      setResultado(`Actas importadas: ${guardadas}.`);
      setRevision(fallidas.length ? { actas: fallidas, problemas: [] } : null);
      if (errores.length) setError(errores.join('\n'));
      if (guardadas) onChanged();
    } finally { setGuardando(false); }
  }

  async function guardarAnexos(id: string, archivos: File[]) {
    const acta = await obtenerActa(id);
    await subirFotosActa(acta, archivos);
  }

  async function importarWord() {
    if (!word || !revisionWord?.acta || guardando || pendiente) return;
    setGuardando(true);
    setError('');
    try {
      const { trabajador: _trabajador, ...p } = revisionWord.acta;
      const { data, error: e } = await supabase.rpc('asignaciones_importar_acta', { p });
      if (e) throw new Error(e.code === '23505' ? 'El acta ya existe en esta empresa.' : e.message);
      setWord(null);
      setResultado(`Acta ${p.numero} importada en ${revisionWord.empresa?.nombre}.`);
      if (word.anexos.length) {
        const archivos = { id: String(data), archivos: word.anexos };
        setPendiente(archivos);
        try {
          await guardarAnexos(archivos.id, archivos.archivos);
          setPendiente(null);
        } catch (e) {
          setError(e instanceof Error ? e.message : 'El anexo quedó pendiente de guardar.');
        }
      }
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo importar el acta.');
    } finally { setGuardando(false); }
  }

  async function reintentarAnexos() {
    if (!pendiente || guardando) return;
    setGuardando(true);
    setError('');
    try {
      await guardarAnexos(pendiente.id, pendiente.archivos);
      setPendiente(null);
      setResultado('Acta y anexo fotográfico guardados.');
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el anexo.');
    } finally { setGuardando(false); }
  }

  return (
    <Modal title={empresa ? `Importar asignaciones · ${empresa.nombre}` : 'Importar asignaciones'} size="lg" onClose={guardando ? () => {} : onClose}>
      <p>Importa actas históricas sin mover inventario. Repite el número de acta en cada renglón de la misma entrega.</p>
      <p className="muted">Usa la primera hoja de Excel y fechas AAAA-MM-DD o DD/MM/AAAA. Conserva cédulas, seriales y teléfonos como texto. Categorías: Línea, Equipo, Oficina, Dotación, EPP, Herramienta y Otro.</p>
      <p className="muted">Para Word, carga un acta de línea telefónica en el formato narrativo con la foto bajo «Anexo fotográfico». El emisor del Word determina la empresa.</p>
      <button type="button" className="btn btn-ghost" onClick={descargar}>Descargar plantilla CSV</button>
      <div className="form-row">
        <label htmlFor="archivo-asignaciones">Archivo de asignaciones</label>
        <input id="archivo-asignaciones" type="file" className="input" accept=".csv,.xlsx,.xls,.docx"
          disabled={leyendo || guardando || !!pendiente} onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void revisar(f);
            e.target.value = '';
          }} />
      </div>
      {leyendo && <p role="status">Revisando archivo…</p>}
      {error && <p role="alert" style={{ whiteSpace: 'pre-line' }}>{error}</p>}
      {resultado && <p role="status">{resultado}</p>}
      {pendiente && <button type="button" className="btn btn-primary" disabled={guardando}
        onClick={() => void reintentarAnexos()}>Reintentar anexo fotográfico</button>}
      {word && revisionWord && (
        <section aria-label="Vista previa del acta Word">
          <h3>Vista previa del acta Word</h3>
          <dl>
            <dt>Empresa</dt><dd>{revisionWord.empresa?.nombre || word.borrador.empresaNombre || 'Sin identificar'}</dd>
            <dt>Destinatario</dt><dd>{word.borrador.trabajador || 'Sin identificar'}{word.borrador.cedula && ` · ${word.borrador.cedula}`}</dd>
            <dt>Acta y fecha</dt><dd>{word.borrador.numero || '—'} · {word.borrador.fecha || '—'}</dd>
            <dt>Entrega</dt><dd>{[word.borrador.entregaNombre, word.borrador.entregaCedula, word.borrador.entregaCargo].filter(Boolean).join(' · ') || '—'}</dd>
            <dt>Asignación</dt><dd>{word.borrador.descripcion || '—'}{word.borrador.cantidad > 0 && ` · ${word.borrador.cantidad} UND`}</dd>
            <dt>Línea y serial</dt><dd>{word.borrador.linea || '—'} · {word.borrador.serial || '—'}</dd>
            <dt>Retornable</dt><dd>{word.borrador.retornable ? 'Sí' : 'No indicado en el acta'}</dd>
          </dl>
          <h4>Anexo fotográfico ({word.anexos.length})</h4>
          <FotosWord archivos={word.anexos} />
          {revisionWord.problemas.length > 0 && <ul role="alert">{revisionWord.problemas.map((e) => <li key={e}>{e}</li>)}</ul>}
          <button type="button" className="btn btn-primary" disabled={guardando || !revisionWord.acta}
            onClick={() => void importarWord()}>{guardando ? 'Guardando…' : 'Guardar acta Word'}</button>
        </section>
      )}
      {revision && (
        <>
          {revision.problemas.length > 0 && <div role="alert">
            <p>Corrige estas filas antes de importar.</p>
            <ul>{revision.problemas.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>}
          {!!revision.actas.length && <ul>{revision.actas.map((a) => (
            <li key={a.numero}><strong>{a.numero} · {a.trabajador}</strong> · {a.fecha}
              <ul>{a.items.map((r, i) => <li key={i}>{r.descripcion} · {r.cantidad} {r.unidad}{r.numero_linea && ` · ${r.numero_linea}`}</li>)}</ul>
            </li>
          ))}</ul>}
          <button className="btn btn-primary" type="button" disabled={guardando || !revision.actas.length || !!revision.problemas.length}
            onClick={() => void importar()}>{guardando ? 'Importando…' : `Importar ${revision.actas.length} acta(s)`}</button>
        </>
      )}
    </Modal>
  );
}

function FotosWord({ archivos }: { archivos: File[] }) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const nuevas = archivos.map((f) => URL.createObjectURL(f));
    setUrls(nuevas);
    return () => nuevas.forEach((url) => URL.revokeObjectURL(url));
  }, [archivos]);

  if (!archivos.length) return <p className="muted">No hay fotografías incrustadas en el anexo.</p>;
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '.75rem' }}>
    {urls.map((url, i) => <img key={url} src={url} alt={`Foto ${i + 1} del anexo`} style={{ width: '100%', maxHeight: 320, objectFit: 'contain' }} />)}
  </div>;
}
