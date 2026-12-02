import './importarActaWord.css';
import { useEffect, useState } from 'react';
import { obtenerActa, subirFotosActa } from './actas.repository';
import { CATEGORIAS_WORD, leerActaWord, resolverActaWord, type ActaWord, type CategoriaWord } from './importarActaWord';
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
  const [viendoPdf, setViendoPdf] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState('');
  const [word, setWord] = useState<{ borrador: ActaWord; anexos: File[]; texto: string; archivo: string } | null>(null);
  const [pendiente, setPendiente] = useState<{ id: string; archivos: File[] } | null>(null);
  const borrador = word?.borrador;
  const revisionWord = word ? resolverActaWord(word.borrador, empresas, personal, actasExistentes) : null;


  const actaPrevia = revisionWord?.acta ?? (borrador ? resolverActaWord(borrador, empresas, personal, []).acta : null);

  function cambiarBorrador(cambios: Partial<ActaWord>) {
    setWord((prev) => prev && { ...prev, borrador: { ...prev.borrador, ...cambios } });
  }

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
        setWord({ ...await leerActaWord(file), archivo: file.name });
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

  async function verActaWord() {
    if (!word || !actaPrevia || !revisionWord?.empresa || viendoPdf || guardando) return;
    setViendoPdf(true);
    setError('');
    try {
      const [{ verActaEntregaPdf }, fotos] = await Promise.all([
        import('./actaEntregaPdf'),
        Promise.all(word.anexos.map((archivo) => new Promise<{ dataUrl: string; filename: string }>((resolve, reject) => {
          const lector = new FileReader();
          lector.onload = () => resolve({ dataUrl: String(lector.result), filename: archivo.name });
          lector.onerror = () => reject(new Error('No se pudo leer una foto del anexo.'));
          lector.readAsDataURL(archivo);
        }))),
      ]);
      const tipos: Record<string, string> = { linea: 'linea_telefonica', equipo: 'equipo_electronico', oficina: 'material_oficina' };
      const items = actaPrevia.items.map((item) => ({ ...item, tipo: (tipos[item.categoria] ?? item.categoria) as Parameters<typeof verActaEntregaPdf>[1][number]['tipo'] }));
      await verActaEntregaPdf(actaPrevia, items, revisionWord.persona, fotos, revisionWord.empresa);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo abrir la vista previa del acta.');
    } finally { setViendoPdf(false); }
  }

  async function importarWord() {
    if (!word || !revisionWord?.acta || guardando || viendoPdf || pendiente) return;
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
    <Modal title={empresa ? `Importar asignaciones · ${empresa.nombre}` : 'Importar asignaciones'} size="lg" onClose={guardando || viendoPdf ? () => {} : onClose}>
      <p>Importa actas históricas sin mover inventario. Repite el número de acta en cada renglón de la misma entrega.</p>
      <p className="muted">Usa la primera hoja de Excel y fechas AAAA-MM-DD o DD/MM/AAAA. Conserva cédulas, seriales y teléfonos como texto. Categorías: Línea, Equipo, Oficina, Dotación, EPP, Herramienta y Otro.</p>
      <p className="muted">Carga un acta Word (.docx) de entrega de equipos, líneas u otros bienes. Revisa los datos detectados, completa los que falten y verifica las fotos del anexo antes de guardar.</p>
      <button type="button" className="btn btn-ghost" onClick={descargar}>Descargar plantilla CSV</button>
      <div className="form-row">
        <label htmlFor="archivo-asignaciones">Archivo de asignaciones</label>
        <input id="archivo-asignaciones" type="file" className="input" accept=".csv,.xlsx,.xls,.docx"
          disabled={leyendo || guardando || viendoPdf || !!pendiente} onChange={(e) => {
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
      {word && borrador && revisionWord && (
        <section className="acta-word-revision" aria-label="Revisión del acta Word">
          <header><h3>Revisar acta Word</h3><p className="muted acta-word-archivo">{word.archivo}</p></header>
          <fieldset className="form-grid-2 acta-word-campos" disabled={guardando || viendoPdf}>
            <legend>Datos del acta</legend>
            <label className="form-row">Empresa
              <select className="input" value={revisionWord.empresa?.clave ?? ''} onChange={(e) => cambiarBorrador({ empresaClave: e.target.value, empresaNombre: '' })}>
                <option value="">{borrador.empresaNombre || 'Selecciona la empresa'}</option>
                {empresas.filter((e) => e.activa).map((e) => <option key={e.clave} value={e.clave}>{e.nombre}</option>)}
              </select>
            </label>
            <label className="form-row">Tipo de destinatario
              <select className="input" value={borrador.destinatarioGrupo === undefined ? 'trabajador' : 'grupo'}
                onChange={(e) => cambiarBorrador({ destinatarioGrupo: e.target.value === 'grupo' ? borrador.trabajador : undefined })}>
                <option value="trabajador">Trabajador</option>
                <option value="grupo">Grupo o área</option>
              </select>
            </label>
            {borrador.destinatarioGrupo !== undefined ? (
              <label className="form-row">Nombre del grupo
                <input className="input" maxLength={120} value={borrador.destinatarioGrupo}
                  onChange={(e) => cambiarBorrador({ destinatarioGrupo: e.target.value })} />
              </label>
            ) : <>
              <label className="form-row">Cédula del destinatario
                <input className="input" value={borrador.cedula} onChange={(e) => cambiarBorrador({ cedula: e.target.value, personaId: undefined })} />
              </label>
              <label className="form-row">Destinatario
                {borrador.trabajador && !revisionWord.persona && <small>En el Word: {borrador.trabajador}</small>}
                <select className="input" value={revisionWord.problemas.some((p) => p.startsWith('El nombre del documento')) ? '' : revisionWord.persona?.id ?? ''} onChange={(e) => {
                  const p = personal.find((ficha) => ficha.id === e.target.value);
                  cambiarBorrador({ personaId: p?.id, trabajador: p ? [p.nombre, p.apellido].filter(Boolean).join(' ') : '', cedula: p?.cedula ?? '' });
                }}>
                  <option value="">{borrador.trabajador || 'Selecciona el destinatario'}</option>
                  {personal.map((p) => <option key={p.id} value={p.id}>{p.nombre} {p.apellido}{p.cedula ? ' · ' + p.cedula : ''}</option>)}
                </select>
              </label>
            </>}
            <label className="form-row">Categoría
              <select className="input" value={borrador.categoria} onChange={(e) => cambiarBorrador({ categoria: e.target.value as CategoriaWord | '' })}>
                <option value="">Selecciona la categoría</option>
                {Object.entries(CATEGORIAS_WORD).map(([clave, nombre]) => <option key={clave} value={clave}>{nombre}</option>)}
              </select>
            </label>
            <label className="form-row">Número de acta
              <input className="input" type="text" value={borrador.numero}
                onChange={(e) => cambiarBorrador({ numero: e.target.value })} />
            </label>
            <label className="form-row">Fecha
              <input className="input" type="date" value={borrador.fecha}
                onChange={(e) => cambiarBorrador({ fecha: e.target.value })} />
            </label>
            <label className="form-row">Descripción de lo entregado
              <input className="input" type="text" value={borrador.descripcion}
                onChange={(e) => cambiarBorrador({ descripcion: e.target.value })} />
            </label>
            <label className="form-row">Cantidad
              <input className="input" type="number" min={1} step={1} value={borrador.cantidad || ''}
                onChange={(e) => cambiarBorrador({ cantidad: Number(e.target.value) })} />
            </label>
            <label className="form-row">Serial o IMEI
              <input className="input" type="text" value={borrador.serial}
                onChange={(e) => cambiarBorrador({ serial: e.target.value })} />
            </label>
            <label className="form-row">Número de línea
              <input className="input" type="text" value={borrador.linea}
                onChange={(e) => cambiarBorrador({ linea: e.target.value })} />
            </label>
            <label className="form-row">Operador
              <input className="input" type="text" value={borrador.operador}
                onChange={(e) => cambiarBorrador({ operador: e.target.value })} />
            </label>
            <label className="form-row">Nombre de quien entrega
              <input className="input" type="text" value={borrador.entregaNombre}
                onChange={(e) => cambiarBorrador({ entregaNombre: e.target.value })} />
            </label>
            <label className="form-row">Cédula de quien entrega
              <input className="input" type="text" value={borrador.entregaCedula}
                onChange={(e) => cambiarBorrador({ entregaCedula: e.target.value })} />
            </label>
            <label className="form-row">Cargo de quien entrega
              <input className="input" type="text" value={borrador.entregaCargo}
                onChange={(e) => cambiarBorrador({ entregaCargo: e.target.value })} />
            </label>
            <label className="form-row">Observaciones
              <input className="input" type="text" value={borrador.observaciones}
                onChange={(e) => cambiarBorrador({ observaciones: e.target.value })} />
            </label>
            <label className="form-row"><span><input type="checkbox" checked={borrador.retornable}
              onChange={(e) => cambiarBorrador({ retornable: e.target.checked })} /> Retornable</span></label>
          </fieldset>
          <section className="acta-word-anexo" aria-label="Anexo fotográfico">
            <h4>Anexo fotográfico ({word.anexos.length})</h4>
            <FotosWord archivos={word.anexos} />
          </section>
          {word.texto && <details className="acta-word-texto"><summary>Ver texto leído del Word</summary><p>{word.texto}</p></details>}
          {revisionWord.problemas.length > 0 && <ul className="acta-word-alertas" role="alert">{revisionWord.problemas.map((e) => <li key={e}>{e}</li>)}</ul>}
          <div className="acta-word-acciones">
            <button type="button" className="btn btn-ghost" disabled={guardando || viendoPdf || !actaPrevia}
              onClick={() => void verActaWord()}>{viendoPdf ? 'Preparando PDF…' : 'Vista previa del acta PDF'}</button>
            <button type="button" className="btn btn-primary" disabled={guardando || viendoPdf || !revisionWord.acta}
              onClick={() => void importarWord()}>{guardando ? 'Guardando…' : 'Guardar acta Word'}</button>
          </div>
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
  return <div className="acta-word-fotos">
    {urls.map((url, i) => <a className="acta-word-foto" key={url} href={url} target="_blank" rel="noopener noreferrer"
      aria-label={`Abrir foto ${i + 1} del anexo`}>
      <img src={url} alt={`Foto ${i + 1} del anexo`} />
    </a>)}
  </div>;
}
