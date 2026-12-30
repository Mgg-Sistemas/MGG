import type { NominaPeriodo, NominaRenglon, Personal } from '@/shared/lib/types';
import { Modal } from '@/shared/ui/Modal';
import { useEffect, useState } from 'react';
import { DescargarAbonosRrhh } from './DescargarAbonosRrhh';
import { listRenglones } from './nomina.repository';

type Periodo = Pick<NominaPeriodo, 'id' | 'codigo' | 'nombre' | 'periodo_desde' | 'periodo_hasta' | 'tasa_bcv'>;

export function SeleccionarNominaAbonos({ cargarPeriodos, personas, cuentaNomina, onClose, descargarDirectorio }: {
  cargarPeriodos: () => Promise<Periodo[]>;
  personas: Personal[];
  cuentaNomina: (persona: Personal) => string | null | undefined;
  onClose: () => void;
  descargarDirectorio?: () => void;
}) {
  const [periodos, setPeriodos] = useState<Periodo[] | null>(null);
  const [periodoId, setPeriodoId] = useState('');
  const [renglones, setRenglones] = useState<NominaRenglon[] | null>(null);
  const [errorPeriodos, setErrorPeriodos] = useState('');
  const [errorPago, setErrorPago] = useState('');

  useEffect(() => {
    let vigente = true;
    cargarPeriodos().then(datos => {
      if (vigente) setPeriodos(datos);
    }).catch(() => {
      if (vigente) setErrorPeriodos('No se pudieron cargar las nóminas.');
    });
    return () => { vigente = false; };
  }, [cargarPeriodos]);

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

  return (
    <Modal title="Datos bancarios · Seleccionar nómina" size="xl" onClose={onClose} footer={
      <>
        {descargarDirectorio && <button type="button" className="btn btn-ghost" onClick={descargarDirectorio}>CSV del directorio para Excel</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      </>
    }>
      {errorPeriodos && <p role="alert">{errorPeriodos}</p>}
      {!errorPeriodos && !periodos && <p role="status">Cargando nóminas…</p>}
      {periodos?.length === 0 && <p>No hay nóminas cargadas para seleccionar.</p>}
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
              {[item.codigo, item.nombre, item.periodo_desde, item.periodo_hasta].filter(Boolean).join(' · ')}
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
