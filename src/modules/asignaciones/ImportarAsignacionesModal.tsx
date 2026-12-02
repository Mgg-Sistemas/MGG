import { useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { supabase } from '@/shared/lib/supabase';
import type { Empresa } from '@/modules/administracion/admin.repository';
import { plantillaAsignaciones, revisarAsignaciones } from './importarAsignaciones';

type Props = {
  empresa: Empresa; personal: { id: string; nombre: string; apellido?: string | null; cedula?: string | null }[];
  numeros: string[]; onClose: () => void; onChanged: () => void;
};

export function ImportarAsignacionesModal({ empresa, personal, numeros, onClose, onChanged }: Props) {
  const [revision, setRevision] = useState<ReturnType<typeof revisarAsignaciones> | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState('');

  function descargar() {
    const url = URL.createObjectURL(new Blob([plantillaAsignaciones()], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla-asignaciones.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function revisar(file: File) {
    setError(''); setResultado(''); setRevision(null);
    if (!/\.(csv|xlsx|xls)$/i.test(file.name) || file.size > 10 * 1024 * 1024) {
      setError('Selecciona CSV o Excel de hasta 10 MB.');
      return;
    }
    setLeyendo(true);
    try {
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
    if (!revision || revision.problemas.length || guardando || !empresa.activa) return;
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

  return (
    <Modal title={`Importar asignaciones · ${empresa.nombre}`} size="lg" onClose={guardando ? () => {} : onClose}>
      <p>Importa actas históricas sin mover inventario. Repite el número de acta en cada renglón de la misma entrega.</p>
      <p className="muted">Usa la primera hoja de Excel y fechas AAAA-MM-DD o DD/MM/AAAA. Conserva cédulas, seriales y teléfonos como texto. Categorías: Línea, Equipo, Oficina, Dotación, EPP, Herramienta y Otro.</p>
      <button type="button" className="btn btn-ghost" onClick={descargar}>Descargar plantilla CSV</button>
      <div className="form-row">
        <label htmlFor="archivo-asignaciones">Archivo de asignaciones</label>
        <input id="archivo-asignaciones" type="file" className="input" accept=".csv,.xlsx,.xls"
          disabled={leyendo || guardando} onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void revisar(f);
            e.target.value = '';
          }} />
      </div>
      {leyendo && <p role="status">Revisando archivo…</p>}
      {error && <p role="alert" style={{ whiteSpace: 'pre-line' }}>{error}</p>}
      {resultado && <p role="status">{resultado}</p>}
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
