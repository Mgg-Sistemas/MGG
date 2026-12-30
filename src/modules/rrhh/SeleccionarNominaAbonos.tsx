import type { NominaPeriodo, NominaRenglon, Personal } from '@/shared/lib/types';
import { Modal } from '@/shared/ui/Modal';
import { useEffect, useState } from 'react';
import { DescargarAbonosRrhh } from './DescargarAbonosRrhh';
import { activoParaAbono } from './archivoAbonosNomina';
import { listRenglones } from './nomina.repository';

type Periodo = Pick<NominaPeriodo, 'id' | 'codigo' | 'nombre' | 'periodo_desde' | 'periodo_hasta' | 'tasa_bcv' | 'empresa' | 'tipo'> & { total_renglones: number };

export function SeleccionarNominaAbonos({ cargarPeriodos, personas: personal, empresaBase, empresasSeleccionadas, cuentaNomina, sueldos100Bs, onClose }: {
  cargarPeriodos: () => Promise<Periodo[]>;
  personas: Personal[];
  empresaBase: string;
  empresasSeleccionadas: string[];
  cuentaNomina: (persona: Personal) => string | null | undefined;
  sueldos100Bs?: ReadonlyMap<string, number>;
  onClose: () => void;
}) {
  const [periodos, setPeriodos] = useState<Periodo[] | null>(null);
  const [elecciones, setElecciones] = useState<Record<string, string>>({});
  const [pagos, setPagos] = useState<{ clave: string; filas: NominaRenglon[] } | null>(null);
  const [error, setError] = useState('');
  const [usarSueldos, setUsarSueldos] = useState(false);
  const empresaDe = (p: { empresa?: string | null }) => p.empresa?.trim() || empresaBase;
  const personas = personal.filter(activoParaAbono);
  const empresas = [...new Set(empresasSeleccionadas.length ? empresasSeleccionadas : personas.map(empresaDe))];

  useEffect(() => {
    let vigente = true;
    setPeriodos(null);
    setError('');
    cargarPeriodos().then(datos => {
      if (vigente) setPeriodos(datos.filter(p => p.total_renglones > 0 && /^quincena(l)?$/i.test(p.tipo ?? 'quincena')));
    }).catch(() => {
      if (vigente) setError('No se pudieron cargar las nóminas.');
    });
    return () => { vigente = false; };
  }, [cargarPeriodos]);

  const grupos = empresas.map(empresa => {
    const activos = personas.filter(p => empresaDe(p) === empresa);
    const opciones = (periodos ?? []).filter(p => empresaDe(p) === empresa);
    const periodo = opciones.find(p => p.id === elecciones[empresa]) ?? opciones[0];
    return { empresa, activos, opciones, periodo };
  });
  const seleccion = grupos.flatMap(g => g.activos.length && g.periodo ? [g.periodo.id] : []);
  const clave = JSON.stringify(seleccion);
  useEffect(() => {
    if (!periodos) return;
    let vigente = true;
    setError('');
    const ids: string[] = JSON.parse(clave);
    Promise.all(ids.map(id => listRenglones(id))).then(listas => {
      if (vigente) setPagos({ clave, filas: listas.flat() });
    }).catch(() => {
      if (vigente) setError('No se pudieron consultar todas las nóminas. Vuelve a abrir el reporte.');
    });
    return () => { vigente = false; };
  }, [clave, periodos]);

  const sinNomina = grupos.filter(g => g.activos.length && !g.periodo);
  const permiteSueldo = sinNomina.length > 0 && sueldos100Bs && sinNomina.some(g =>
    g.activos.some(p => (sueldos100Bs.get(p.id) ?? 0) > 0));
  const incluirSueldos = permiteSueldo && (!seleccion.length || usarSueldos);
  const listo = periodos && pagos?.clave === clave && !error;
  const filas = grupos.flatMap(({ periodo, activos }) => {
    if (!periodo) return [];
    const ids = new Set(activos.map(p => p.id));
    return (pagos?.filas ?? []).filter(r => r.periodo_id === periodo.id && r.personal_id && ids.has(r.personal_id))
      .map(r => ({ ...r, tasaPeriodo: periodo.tasa_bcv }));
  });
  const sueldos = incluirSueldos ? sinNomina.flatMap(g => g.activos.map(p => ({
    id: p.id, personal_id: p.id, nombre: [p.nombre, p.apellido].filter(Boolean).join(' '),
    montoBsReporte: sueldos100Bs.get(p.id) ?? 0,
  }))) : [];
  const codigo = grupos.length > 1 ? 'varias-empresas' : grupos[0]?.periodo?.codigo ?? 'sueldo-100-bs';

  return (
    <Modal title="CSV bancario · Vista previa" size="xl" onClose={onClose} footer={
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>
    }>
      {error && <p role="alert">{error}</p>}
      {!error && !listo && <p role="status">Cargando nóminas y pagos…</p>}
      {periodos && grupos.map(({ empresa, activos, opciones, periodo }) => (
        <label key={empresa} style={{ display: 'grid', gap: '.3rem', marginBottom: '.75rem' }}>
          <strong>{empresa} · {activos.length} activos</strong>
          {!activos.length ? 'Sin personal activo para los filtros seleccionados.' : periodo ? <>
            <select className="select" value={periodo.id} onChange={e => {
              setElecciones({ ...elecciones, [empresa]: e.target.value });
              setPagos(null);
            }}>
              {opciones.map(p => <option key={p.id} value={p.id}>
                {[p.codigo, p.nombre, p.periodo_desde, p.periodo_hasta].filter(Boolean).join(' · ')}
              </option>)}
            </select>
            {listo && <small>{filas.filter(r => r.periodo_id === periodo.id).length} pagos antes de validar cuentas</small>}
          </> : incluirSueldos ? 'Sin quincena · CSV al 50 % del sueldo mensual' : 'Sin nómina con pagos. Queda fuera del archivo.'}
        </label>
      ))}
      {listo && permiteSueldo && seleccion.length > 0 && <label>
        <input type="checkbox" checked={usarSueldos} onChange={e => setUsarSueldos(e.target.checked)} />
        Incluir en el CSV con medio sueldo a las empresas sin quincena ({sinNomina.map(g => g.empresa).join(', ')})
      </label>}
      {listo && <DescargarAbonosRrhh key={clave + String(incluirSueldos)} codigo={codigo}
        renglones={[...filas, ...sueldos]} personas={personas} cuentaNomina={cuentaNomina} />}
    </Modal>
  );
}
