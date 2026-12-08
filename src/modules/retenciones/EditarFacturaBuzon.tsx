import { useId, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { useDescartar } from '@/modules/libroFiscal/confirmarDescartar';
import { leerMonto, numeroATexto } from '@/modules/libroFiscal/validarCarga';
import { hoyVenezuela } from '@/shared/lib/rangosFecha';
import { actualizarFacturaBuzon, TIPOS_DOCUMENTO_BUZON, type FacturaBuzon, type TipoDocumentoBuzon } from './facturasBuzon.repository';
import { previsualizarAdjuntoBuzon } from './adjuntosBuzon';

export function EditarFacturaBuzon({
  factura,
  onClose,
  onGuardada,
}: {
  factura: FacturaBuzon;
  onClose: () => void;
  onGuardada: (factura: FacturaBuzon) => void;
}) {
  const formId = useId();
  const [datos, setDatos] = useState({
    proveedorNombre: factura.proveedorNombre,
    proveedorRif: factura.proveedorRif || '',
    tipoDocumento: factura.tipoDocumento,
    facturaNumero: factura.facturaNumero,
    facturaControl: factura.facturaControl || '',
    facturaFecha: factura.facturaFecha,
    moneda: factura.moneda,
    monto: numeroATexto(factura.montoTotal),
    tasa: factura.tasa != null ? numeroATexto(factura.tasa) : '',
    descripcion: factura.descripcion || '',
    observaciones: factura.observaciones || '',
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const { marcarSucio, pedirCierre, dialogo } = useDescartar(onClose, guardando);
  const monto = leerMonto(datos.monto);
  const tasa = datos.tasa.trim() ? leerMonto(datos.tasa) : null;
  const equivalenteBs = monto == null ? null : datos.moneda === 'Bs' ? monto : tasa && tasa > 0 ? monto * tasa : null;

  async function guardar() {
    setError('');
    if (monto == null || monto < 0) { setError('Escribe un monto válido con punto o coma decimal.'); return; }
    if (datos.tasa.trim() && (tasa == null || tasa <= 0)) { setError('La tasa debe ser un número positivo.'); return; }
    setGuardando(true);
    try {
      const actualizada = await actualizarFacturaBuzon(factura, { ...datos, montoTotal: monto, tasa });
      toast('Factura corregida. Los soportes y la fecha de carga se conservaron.', 'success');
      onGuardada(actualizada);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo corregir la factura.');
    } finally {
      setGuardando(false);
    }
  }

  const campos = [
    ['proveedorNombre', 'Proveedor'],
    ['proveedorRif', 'RIF'],
    ['facturaNumero', 'N° factura'],
    ['facturaControl', 'N° control'],
    ['facturaFecha', 'Fecha de factura'],
    ['monto', 'Monto del soporte (en la moneda seleccionada)'],
    ['tasa', 'Tasa Bs por USD'],
  ] as const;

  return (
    <>
      <Modal
        title={`Editar factura · ${factura.facturaNumero || 'Sin número'}`}
        size="lg"
        onClose={pedirCierre}
        footer={
          <>
            <button type="button" className="btn btn-ghost" disabled={guardando} onClick={pedirCierre}>Cancelar</button>
            <button type="submit" form={formId} className="btn btn-primary" disabled={guardando}>
              {guardando ? 'Guardando corrección…' : 'Guardar corrección'}
            </button>
          </>
        }
      >
        <p><strong>{factura.empresaNombre}</strong> · Corrige los datos del registro existente. Los soportes originales se conservan.</p>
        {error && <p role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
        <form id={formId} onChange={marcarSucio} onSubmit={(e) => { e.preventDefault(); if (!guardando) void guardar(); }}>
          <fieldset disabled={guardando} style={{ border: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '.8rem' }}>
            <label>
              Tipo de documento
              <select className="select" value={datos.tipoDocumento} onChange={(e) => setDatos({ ...datos, tipoDocumento: e.target.value as TipoDocumentoBuzon })}>
                {TIPOS_DOCUMENTO_BUZON.map((t) => <option key={t.valor} value={t.valor}>{t.etiqueta}</option>)}
              </select>
            </label>
            <label>
              Moneda del soporte
              <select className="select" value={datos.moneda} onChange={(e) => setDatos({ ...datos, moneda: e.target.value as 'Bs' | 'USD' })}>
                <option value="Bs">Bolívares (Bs)</option>
                <option value="USD">Dólares (USD)</option>
              </select>
            </label>
            {campos.map(([key, titulo]) => (
              <label key={key}>
                {titulo}
                <input
                  className="input"
                  type={key === 'facturaFecha' ? 'date' : 'text'}
                  inputMode={key === 'monto' || key === 'tasa' ? 'decimal' : undefined}
                  max={key === 'facturaFecha' ? hoyVenezuela() : undefined}
                  value={datos[key]}
                  onChange={(e) => setDatos({ ...datos, [key]: e.target.value })}
                />
              </label>
            ))}
            <label>
              Qué se compró
              <textarea className="input" value={datos.descripcion} onChange={(e) => setDatos({ ...datos, descripcion: e.target.value })} />
            </label>
            <label>
              Observaciones
              <textarea className="input" value={datos.observaciones} onChange={(e) => setDatos({ ...datos, observaciones: e.target.value })} />
            </label>
          </fieldset>
        </form>
        <p>
          <strong>Total corregido: {datos.moneda} {monto == null ? '—' : monto.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
          {equivalenteBs != null && datos.moneda !== 'Bs' ? ` · Bs ${equivalenteBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''}
        </p>
        <p className="muted">Cambiar la moneda conserva el importe escrito; revisa ambos contra el soporte antes de guardar.</p>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          {factura.adjuntos.map((adj) => (
            <button
              key={adj.id}
              type="button"
              className="btn btn-ghost"
              onClick={() => void previsualizarAdjuntoBuzon(adj).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo abrir el soporte.', 'error'))}
            >
              Ver soporte · {adj.nombreOriginal || adj.nombre || adj.tipo}
            </button>
          ))}
        </div>
      </Modal>
      {dialogo}
    </>
  );
}
