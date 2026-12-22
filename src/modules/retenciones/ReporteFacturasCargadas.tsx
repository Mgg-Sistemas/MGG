import { CargaModulo } from '@/shared/ui/CargaModulo';
import { ResumenBuzonEmpresa } from './ResumenBuzonEmpresa';
import { listEmpresasReceptoras, type EmpresaReceptora } from './empresasReceptoras.repository';
import { esEmpresaPrincipal } from './empresaActual';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { listFacturasBuzon, type FacturaBuzon } from './facturasBuzon.repository';
import { facturasCargadasMes, tablaFacturasCargadas } from './facturasCargadasReporte';
import { mesCargaBuzon } from './mesesBuzon';
import { descargarCsv, reporteExcel, reportePdf, type CabeceraReporte } from './reportesRetencionesArchivos';
import type { ConfigRetencion } from '@/modules/libroFiscal/retencionesCalculo';
import { formatoMonto } from './reportesRetenciones';
import { useRealtime } from '@/shared/lib/useRealtime';
import { toast } from '@/shared/ui/Toast';

export function ReporteFacturasCargadas({
  empresaId,
  empresaNombre,
  config,
  resumenGeneral = false,
}: {
  resumenGeneral?: boolean;
  empresaId?: string | null;
  empresaNombre?: string;
  config: ConfigRetencion | null;
}) {
  const [empresas, setEmpresas] = useState<EmpresaReceptora[]>([]);
  const [mes, setMes] = useState(() => mesCargaBuzon(new Date().toISOString()));
  const [datos, setDatos] = useState<FacturaBuzon[] | null>(null);
  const [error, setError] = useState('');
  const [generando, setGenerando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [facturas, receptoras] = await Promise.all([listFacturasBuzon(), listEmpresasReceptoras()]);
      setDatos(facturas);
      setEmpresas(receptoras);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron leer las facturas cargadas.');
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);
  useRealtime(['retencion_facturas_externas'], () => { void cargar(); });

  const filas = useMemo(
    () => (!mes && !resumenGeneral ? [] : facturasCargadasMes(datos ?? [], resumenGeneral ? '' : mes, empresaId)),
    [datos, mes, empresaId, resumenGeneral],
  );
  const tabla = useMemo(() => tablaFacturasCargadas(filas), [filas]);
  const resumen = useMemo(() => {
    const montos = new Map<string, number>();
    for (const f of filas) if (f.estatus !== 'descartada') montos.set(f.moneda, (montos.get(f.moneda) ?? 0) + f.montoTotal);
    return `Total facturas vigentes: ${[...montos].map(([m, n]) => `${m} ${formatoMonto(n)}`).join(' · ') || '0'} · Descartadas: ${filas.filter((f) => f.estatus === 'descartada').length}`;
  }, [filas]);

  async function exportar(tipo: 'pdf' | 'excel' | 'csv') {
    if (!/^\d{4}-\d{2}$/.test(mes)) return;
    const [anio, numeroMes] = mes.split('-').map(Number);
    const hasta = `${mes}-${new Date(Date.UTC(anio, numeroMes, 0)).getUTCDate()}`;
    const cabecera: CabeceraReporte = {
      titulo: `Facturas cargadas en Buzón Móvil · ${empresaNombre || 'Todas las empresas'}`,
      rango: { desde: `${mes}-01`, hasta },
      filtros: 'Mes de carga en Venezuela · Incluye todos los estados · Más recientes primero',
      registros: filas.length,
      orientacion: 'horizontal',
      resumen,
      totales: { retenidoBs: 0, sinTasa: 0, porMoneda: [] },
    };
    setGenerando(true);
    try {
      if (tipo === 'pdf') await reportePdf(tabla, cabecera, config);
      else if (tipo === 'excel') await reporteExcel(tabla, cabecera, config);
      else descargarCsv(tabla, cabecera);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el reporte.', 'error');
    } finally {
      setGenerando(false);
    }
  }

  const empresa = empresas.find((e) => e.id === empresaId || (esEmpresaPrincipal({ id: empresaId ?? '' }) && esEmpresaPrincipal(e)));

  if (resumenGeneral) {
    return (
      <section className="lfv8-rep-constructor" style={{ minWidth: 0 }}>
        <h2>Resumen del Buzón por empresa</h2>
        {error && <p role="alert">{error} <button type="button" className="btn btn-ghost" onClick={() => void cargar()}>Reintentar</button></p>}
        {!datos && !error && <CargaModulo tipo="tabla" etiqueta={"Cargando resumen…"} />}
        {empresa && datos && !error && <ResumenBuzonEmpresa empresa={empresa} facturas={filas} />}
        {!empresa && datos && !error && <p>Selecciona una empresa en la cabecera de Retenciones.</p>}
      </section>
    );
  }

  return (
    <section className="lfv8-rep-constructor" style={{ minWidth: 0 }}>
      <h2>Facturas cargadas en el mes · Buzón Móvil</h2>
      <p className="muted">
        {empresaNombre || 'Todas las empresas'}. Incluye las facturas pendientes y retenidas, sin limitar la ciudad. El mes corresponde a su carga en el sistema, aunque la factura tenga otra fecha.
      </p>
      <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <label>
          Mes de carga <input type="month" className="input" value={mes} onChange={(e) => setMes(e.target.value)} />
        </label>
        {(['pdf', 'excel', 'csv'] as const).map((tipo) => (
          <button
            type="button"
            className="btn btn-ghost"
            key={tipo}
            disabled={generando || !datos || !!error || !mes || !filas.length}
            onClick={() => void exportar(tipo)}
          >
            {generando ? 'Preparando…' : tipo.toUpperCase()}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error} <button type="button" className="btn btn-ghost" onClick={() => void cargar()}>Reintentar</button></p>}
      {!datos && !error && <CargaModulo tipo="tabla" etiqueta={"Cargando facturas…"} />}
      {datos && !error && <p>{filas.length} documento(s) · {resumen}</p>}
      <div className="table-wrap" style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead>
            <tr>{tabla.encabezados.map((c) => <th key={c}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {tabla.filas.map((f, i) => (
              <tr key={filas[i].id}>
                {f.map((c, j) => <td key={j}>{typeof c === 'number' ? formatoMonto(c) : c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {datos && !error && !filas.length && <p>Sin facturas cargadas en el mes elegido para esta empresa.</p>}
    </section>
  );
}
