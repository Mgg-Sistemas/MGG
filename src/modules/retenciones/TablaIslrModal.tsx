import { useEffect, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { sustraendoIslr } from '@/modules/libroFiscal/retencionesCalculo';
import tabla from './tablaIslrDecreto1808.json';

const sujetos = ['Persona natural no residente', 'Persona natural residente', 'Persona jurídica no domiciliada', 'Persona jurídica domiciliada'];
const porcentaje = (valor: number | string | null) => typeof valor === 'number' ? `${valor.toLocaleString('es-VE')} %` : valor ?? '—';
const bs = (valor: number) => `Bs ${valor.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function TablaIslrModal({ valorUt, onClose }: { valorUt?: number; onClose: () => void }) {
  const [sujeto, setSujeto] = useState(3);
  const [busqueda, setBusqueda] = useState('');
  const [valorConfigurado, setValorConfigurado] = useState(0);
  useEffect(() => {
    if (valorUt !== undefined) return;
    let vigente = true;
    void import('@/modules/libroFiscal/retencionesFiscal.repository')
      .then(({ getConfigRetencion }) => getConfigRetencion())
      .then((config) => { if (vigente) setValorConfigurado(config.valorUt); })
      .catch(() => undefined);
    return () => { vigente = false; };
  }, [valorUt]);
  const valorActual = valorUt ?? valorConfigurado;
  const ut = valorActual > 0 ? valorActual : tabla.unidadReferencia;
  const termino = busqueda.trim().toLocaleLowerCase('es');
  const filas = tabla.conceptos.filter((fila) =>
    [fila.concepto, fila.articulo, fila.sujetos[sujeto].codigo].some((v) => v?.toLocaleLowerCase('es').includes(termino)),
  );

  return <Modal title="Tabla de retenciones de ISLR" size="xl" onClose={onClose}>
    <p>Decreto 1.808 · Unidad tributaria {valorActual > 0 ? 'configurada' : 'de referencia'} <strong>{bs(ut)}</strong>.</p>
    <div className="form-grid">
      <label>Tipo de contribuyente
        <select className="select" value={sujeto} onChange={(e) => setSujeto(Number(e.target.value))}>
          {sujetos.map((nombre, i) => <option key={nombre} value={i}>{nombre}</option>)}
        </select>
      </label>
      <label>Buscar concepto o código SENIAT
        <input className="input" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </label>
    </div>
    <div className="table-responsive">
      <table className="table">
        <thead><tr><th>Concepto</th><th>Art. 9</th><th>Código SENIAT</th><th>Base</th><th>Tasa</th>{sujeto === 1 && <><th>Mínimo</th><th>Sustraendo</th></>}</tr></thead>
        <tbody>{filas.map((fila) => {
          const regla = fila.sujetos[sujeto];
          const aplicaMinimo = sujeto === 1 && fila.sustraendoPnr && typeof regla.tasa === 'number';
          return <tr key={fila.concepto}>
            <td>{fila.concepto}</td><td>{fila.articulo}</td><td>{regla.codigo ?? '—'}</td>
            <td>{porcentaje(regla.base)}</td><td>{regla.tasa == null ? 'No aplica' : porcentaje(regla.tasa)}</td>
            {sujeto === 1 && <><td>{aplicaMinimo ? bs(ut * tabla.factor) : '—'}</td>
              <td>{aplicaMinimo ? bs(sustraendoIslr(Number(regla.tasa), ut)) : '—'}</td></>}
          </tr>;
        })}</tbody>
      </table>
    </div>
    {!filas.length && <p>No se encontraron conceptos.</p>}
    {sujeto === 2 && <details><summary>Tramos de la Tarifa N.º 2</summary>
      <ul><li>Hasta 2.000 UT · 15 %</li><li>Más de 2.000 hasta 3.000 UT · 22 % menos 140 UT</li>
        <li>Más de 3.000 UT · 34 % menos 500 UT</li></ul>
    </details>}
    <p className="muted">Los conceptos con base especial o tarifa por tramos deben determinarse en el registro fiscal.</p>
  </Modal>;
}
