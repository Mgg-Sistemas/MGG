import { useRef, useState } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { Modal } from '@/shared/ui/Modal';
import { SoportesReintegro } from './SoportesReintegro';

const BUCKET = 'avisos-reintegro-proveedor';
const fechaLocal = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Caracas' }).format(new Date());
const tipos = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif']);

interface SoporteAviso { path: string; nombre: string; tipo: string }

export interface AvisoReintegroProveedor {
  recibido?: boolean;
  fecha: string | null;
  referencia: string;
  registradoEn: string;
  soportes: SoporteAviso[];
}

export function estadoAvisoReintegro(aviso?: AvisoReintegroProveedor | null) {
  return !aviso ? 'Esperando' : aviso.recibido === false ? 'No recibido' : 'Recibido · Por confirmar';
}

export function VerAvisoReintegroProveedor({ aviso }: { aviso: AvisoReintegroProveedor }) {
  const [vista, setVista] = useState<{ url: string; soporte: SoporteAviso } | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function ver(soporte: SoporteAviso) {
    setCargando(true);
    setError('');
    try {
      const { data, error: errorUrl } = await supabase.storage.from(BUCKET).createSignedUrl(soporte.path, 300);
      if (errorUrl || !data?.signedUrl) throw errorUrl;
      setVista({ url: data.signedUrl, soporte });
    } catch {
      setError('No se pudo abrir el soporte.');
    } finally {
      setCargando(false);
    }
  }

  return <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'inherit', gap: '.35rem' }}>
    <small className="muted">{aviso.fecha || aviso.registradoEn.slice(0, 10)}</small>
    {aviso.soportes.length > 0 && <div
      role="group" aria-label="Soportes del reintegro"
      style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'inherit', gap: '.35rem' }}>
      {aviso.soportes.map((soporte, indice) => <button type="button" key={soporte.path} className="btn btn-xs"
        style={{ whiteSpace: 'nowrap' }} disabled={cargando} title={soporte.nombre}
        aria-label={`Vista previa de ${soporte.nombre}`} onClick={() => void ver(soporte)}>
        <span aria-hidden="true">👁</span> Vista previa{aviso.soportes.length > 1 ? ` ${indice + 1}` : ''}
      </button>)}
    </div>}
    {error && <p role="alert">{error}</p>}
    {vista && <Modal title={vista.soporte.nombre} onClose={() => setVista(null)}>
      {vista.soporte.tipo === 'application/pdf'
        ? <iframe src={vista.url} title={vista.soporte.nombre} style={{ width: '100%', minHeight: '60vh', border: 0 }} />
        : <img src={vista.url} alt={vista.soporte.nombre} style={{ maxWidth: '100%', maxHeight: '70vh' }} />}
    </Modal>}
  </div>;
}

export function RegistrarAvisoReintegroProveedor({
  id, proveedor, monto, onClose, onSaved, deCompras = false,
}: {
  id: string; proveedor: string; monto: string; onClose: () => void; deCompras?: boolean;
  onSaved: (aviso: AvisoReintegroProveedor) => void;
}) {
  const [fecha, setFecha] = useState(fechaLocal);
  const [recibido, setRecibido] = useState(true);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [guardando, setGuardando] = useState(false);
  const guardadoEnCurso = useRef(false);
  const [error, setError] = useState('');

  async function guardar() {
    if (guardadoEnCurso.current) return;
    if (recibido && !fecha) { setError('Indica la fecha de recepción.'); return; }
    if (recibido && archivos.some((archivo) => !tipos.has(archivo.type))) {
      setError('Adjunta imágenes PNG, JPG, WEBP, GIF o un PDF.');
      return;
    }
    guardadoEnCurso.current = true;
    setGuardando(true);
    setError('');
    const soportes: SoporteAviso[] = [];
    const almacenamiento = supabase.storage.from(BUCKET);
    try {
      for (const archivo of recibido ? archivos : []) {
        const path = id + '/' + crypto.randomUUID();
        const { error: errorCarga } = await almacenamiento.upload(path, archivo, { contentType: archivo.type });
        if (errorCarga) throw new Error(errorCarga.message);
        soportes.push({ path, nombre: archivo.name.slice(0, 240), tipo: archivo.type });
      }
      const { data, error: errorGuardado } = await supabase.rpc(deCompras ? 'registrar_seguimiento_reintegro_compra' : 'registrar_seguimiento_reintegro_proveedor', {
        p_id: id, p_recibido: recibido, p_fecha: recibido ? fecha : null, p_soportes: soportes,
      });
      if (errorGuardado || !data) throw new Error(errorGuardado?.message ?? 'No se confirmó el aviso.');
      onSaved(data as AvisoReintegroProveedor);
    } catch (err) {
      if (soportes.length) {
        try { await almacenamiento.remove(soportes.map((s) => s.path)); } catch { /* Conserva el error de guardado. */ }
      }
      setError(err instanceof Error ? err.message : 'No se pudo registrar el aviso.');
    } finally {
      guardadoEnCurso.current = false;
      setGuardando(false);
    }
  }

  return <Modal title="Registrar recepción del reintegro" onClose={() => { if (!guardando) onClose(); }}
    footer={<>
      <button type="button" className="btn btn-ghost" disabled={guardando} onClick={onClose}>Cancelar</button>
      <button type="button" className="btn btn-primary" disabled={guardando} onClick={() => void guardar()}>
        {guardando ? 'Guardando…' : 'Guardar estado'}
      </button>
    </>}>
    <p><strong>{proveedor}</strong> · {monto} por reintegrar</p>
    <p className="muted">Tesorería confirmará el importe efectivamente recibido en caja o banco.</p>
    <fieldset disabled={guardando} style={{ border: 0, margin: 0, padding: 0 }}>
      <div className="form-grid">
        <label className="form-row">¿Se recibió el reintegro?
          <select className="input" value={recibido ? 'si' : 'no'} onChange={(e) => setRecibido(e.target.value === 'si')}>
            <option value="si">Sí, recibido</option>
            <option value="no">No recibido</option>
          </select>
        </label>
        {recibido && <label className="form-row">Fecha de recepción
          <input className="input" type="date" value={fecha} max={fechaLocal()} onChange={(e) => setFecha(e.target.value)} />
        </label>}
      </div>
      {recibido && <SoportesReintegro archivos={archivos} onChange={setArchivos} />}
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </Modal>;
}
