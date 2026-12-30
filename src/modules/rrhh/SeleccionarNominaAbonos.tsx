import type { NominaPeriodo, NominaRenglon, Personal } from '@/shared/lib/types';
import { Modal } from '@/shared/ui/Modal';
import { useEffect, useState } from 'react';
import { DescargarAbonosRrhh } from './DescargarAbonosRrhh';
import { activoParaAbono } from './archivoAbonosNomina';
import { listRenglones } from './nomina.repository';

type Periodo = Pick<NominaPeriodo, 'id' | 'codigo' | 'nombre' | 'periodo_desde' | 'periodo_hasta' | 'tasa_bcv' | 'empresa'> & { total_renglones: number };

export function SeleccionarNominaAbonos({ cargarPeriodos, personas: personal, cuentaNomina, sueldos100Bs, onClose }: {
  cargarPeriodos: () => Promise<Periodo[]>;
  personas: Personal[];
  cuentaNomina: (persona: Personal) => string | null | undefined;
  sueldos100Bs?: ReadonlyMap<string, number>;
  onClose: () => void;
}) {
  const [periodos, setPeriodos] = useState<Periodo[] | null>(null);
  const [periodoId, setPeriodoId] = useState('');
  const [renglones, setRenglones] = useState<NominaRenglon[] | null>(null);
  const [errorPeriodos, setErrorPeriodos] = useState('');
  const [errorPago, setErrorPago] = useState('');

  const personas = personal.filter(activoParaAbono);
  const hayActivos = personas.length > 0;
  const empresas = JSON.stringify([...new Set(personas.map(p => p.empresa).filter(Boolean))].sort());
  useEffect(() => {
    let vigente = true;
    if (!hayActivos) return;
    cargarPeriodos().then(datos => {
      if (!vigente) return;
      const incluidas = new Set<string>(JSON.parse(empresas));
      const disponibles = datos.filter(p => p.total_renglones > 0 &&
        (!incluidas.size || !p.empresa || incluidas.has(p.empresa)));
      setPeriodos(disponibles);
      // Ambos repositorios entregan las nóminas por fecha de creación descendente.
      setPeriodoId(disponibles[0]?.id ?? '');
    }).catch(() => {
      if (vigente) setErrorPeriodos('No se pudieron cargar las nóminas.');
    });
    return () => { vigente = false; };
  }, [cargarPeriodos, empresas, hayActivos]);

  useEffect(() => {
    if (!periodoId) return;
    let vigente = true;
    listRenglones(periodoId).then(datos => {
      if (vigente) setRenglones(datos);
    }).catch(() => {
      if (vigente) setErrorPago('No se pudieron cargar los pagos de la nómina.');
    });
    return () => { vigente = false; };
  }, [periodoId]);

  const periodo = periodos?.find(item => item.id === periodoId);
  const ids = new Set(personas.map(persona => persona.id));
  const filas = renglones?.filter(renglon => renglon.personal_id && ids.has(renglon.personal_id));
  const permiteSueldo = periodos?.length === 0 && sueldos100Bs && personas.some(p => (sueldos100Bs.get(p.id) ?? 0) > 0);

  if (!personas.length) return <Modal title="CSV bancario" onClose={onClose}><p role="status">No hay empleados activos para este filtro.</p></Modal>;

  return (
    <Modal title="CSV bancario · Vista previa" size="xl" onClose={onClose} footer={
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>
    }>
      {errorPeriodos && <p role="alert">{errorPeriodos}</p>}
      {!errorPeriodos && !periodos && <p role="status">Cargando nóminas…</p>}
      {periodos?.length === 0 && <p role="status">
        {permiteSueldo
          ? 'Sin nómina con pagos. Vista previa del sueldo al 100 % en Bs. Usa esta opción solo si corresponde pagar ese monto.'
          : 'No hay nóminas con pagos ni sueldos positivos en Bs para este filtro.'}
      </p>}
      {permiteSueldo && <DescargarAbonosRrhh codigo="sueldo-100-bs" personas={personas} cuentaNomina={cuentaNomina}
        renglones={personas.map(persona => ({
          id: persona.id,
          personal_id: persona.id,
          nombre: `${persona.nombre || ''} ${persona.apellido || ''}`.trim(),
          montoBsReporte: sueldos100Bs.get(persona.id) ?? 0,
        }))} />}
      {!!periodos?.length && (
        <label style={{ display: 'grid', gap: '.3rem', marginBottom: '.75rem' }}>
          Pago de nómina
          <select className="select" value={periodoId} onChange={evento => {
            setRenglones(null);
            setErrorPago('');
            setPeriodoId(evento.target.value);
          }}>
            <option value="">Seleccionar nómina</option>
            {periodos.map(item => <option key={item.id} value={item.id}>
              {[item.empresa, item.codigo, item.nombre, item.periodo_desde, item.periodo_hasta].filter(Boolean).join(' · ')}
            </option>)}
          </select>
        </label>
      )}
      {errorPago && <p role="alert">{errorPago}</p>}
      {periodo && !errorPago && !renglones && <p role="status">Cargando pagos…</p>}
      {periodo && filas && (filas.length
        ? <DescargarAbonosRrhh key={periodo.id} codigo={periodo.codigo} tasa={periodo.tasa_bcv}
            renglones={filas} personas={personas} cuentaNomina={cuentaNomina} />
        : <p>Esta nómina no tiene pagos para los trabajadores incluidos en el reporte.</p>)}
    </Modal>
  );
}
