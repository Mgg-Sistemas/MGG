import type { Personal } from '@/shared/lib/types';
import { getBinance3, getTasaHoy, getTasasMercado } from '@/modules/tesoreria/tasas.repository';
import { SelectorTasaCsv, importeCsv, useTasaCsv } from './SelectorTasaCsv';
import { useEffect, useState } from 'react';
import { activoParaAbono, generarArchivoAbonosNomina, generarExcelAbonosNomina, montoAbonoNominaBs, resolverTitularAbonoNomina, textoAbonosNomina, type AbonoNomina } from './archivoAbonosNomina';
import { leerCuentas } from './datosBancarios';

type Renglon = { id: string; nombre: string; personal_id?: string | null } & (
  { montoBsReporte: number } |
  (Parameters<typeof montoAbonoNominaBs>[0] & { tasa_bs?: number | null; tasaPeriodo?: number | null })
);

function prepararAbono(renglon: Renglon, persona: Personal | undefined, cuentaNomina: string | null | undefined, tasaPeriodo: number | null | undefined) {
  if (!persona) return { error: 'El pago no tiene una ficha disponible.' };
  let datos: unknown = persona.datos_pago;
  if (typeof datos === 'string') {
    try { datos = JSON.parse(datos); } catch { datos = null; }
  }
  const { titular, error } = resolverTitularAbonoNomina(cuentaNomina, leerCuentas(datos));
  if (!titular) return { error };

  const montoBs = 'montoBsReporte' in renglon
    ? renglon.montoBsReporte
    : montoAbonoNominaBs(renglon, Number(renglon.tasa_bs) > 0 ? renglon.tasa_bs : renglon.tasaPeriodo ?? tasaPeriodo);
  if (!(montoBs > 0)) return { error: 'El pago no tiene un monto positivo en Bs o una tasa registrada para convertirlo.' };
  const abono: AbonoNomina = { ...titular, montoBs };
  try {
    textoAbonosNomina([abono]);
    return { abono };
  } catch {
    return { error: 'El nombre del titular contiene caracteres que no admite el archivo.' };
  }
}

export function DescargarAbonosRrhh({ codigo, tasa, renglones, personas, cuentaNomina }: {
  codigo: string;
  tasa?: number | null;
  renglones: Renglon[];
  personas: Personal[];
  cuentaNomina: (persona: Personal) => string | null | undefined;
}) {
  const sueldo = renglones.some(renglon => 'montoBsReporte' in renglon);
  const mixto = sueldo && renglones.some(r => !('montoBsReporte' in r));
  const [excluidos, setExcluidos] = useState<Set<string>>(() => new Set());
  const [errorArchivo, setErrorArchivo] = useState('');
  const cambio = useTasaCsv();
  const [referencias, setReferencias] = useState({ bcv: 0, euro: 0, usdt: 0 });
  useEffect(() => {
    let activo = true;
    const hoy = getTasaHoy().catch(() => null);
    const mercado = getTasasMercado().catch(() => null);
    const binance = getBinance3().catch(() => null);
    void Promise.all([hoy, mercado]).then(([t, m]) => {
      if (activo) setReferencias(prev => ({ ...prev, bcv: Number(t?.usd ?? m?.bcvUsd) || 0, euro: Number(t?.eur) || 0 }));
    });
    void Promise.all([binance, mercado]).then(([b, m]) => {
      if (activo) setReferencias(prev => ({ ...prev, usdt: Number(b?.promedio ?? m?.usdtVes ?? b?.sell ?? b?.buy) || 0 }));
    });
    return () => { activo = false; };
  }, []);
  const porId = new Map(personas.filter(activoParaAbono).map(persona => [persona.id, persona]));
  const filas = renglones.filter(r => porId.has(r.personal_id ?? "")).map(renglon => {
    const persona = porId.get(renglon.personal_id || '');
    const base = Number('montoBsReporte' in renglon ? persona?.sueldo_base : renglon.neto_usd);
    const fila = prepararAbono(renglon, persona, persona ? cuentaNomina(persona) : null, tasa);
    const montoCsv = fila.abono ? importeCsv(fila.abono.montoBs, base, cambio.tasa,
      'montoBsReporte' in renglon ? 'mensual' : 'recibo') : 0;
    return { renglon, montoCsv, ...fila };
  });
  const abonos = filas.flatMap(fila => fila.abono && !excluidos.has(fila.renglon.id) ? [fila.abono] : []);
  const resumen = new Map<string, { incluidos: number; revisar: number }>();
  for (const fila of filas) {
    const empresa = porId.get(fila.renglon.personal_id ?? '')?.empresa || 'Sin empresa';
    const grupo = resumen.get(empresa) ?? { incluidos: 0, revisar: 0 };
    if (!fila.abono) grupo.revisar++;
    else if (!excluidos.has(fila.renglon.id)) grupo.incluidos++;
    resumen.set(empresa, grupo);
  }
  const csv = filas.flatMap(({ renglon, abono, montoCsv }) => abono && !excluidos.has(renglon.id)
    ? [{ ...abono, montoBs: montoCsv }] : []);
  const invalido = !csv.length || csv.some(a => !(a.montoBs > 0));
  const incompletos = filas.length - filas.filter(fila => fila.abono).length;
  const bs = (monto: number) => monto.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  async function descargar(formato: 'csv' | 'txt' | 'xlsx') {
    if (formato === 'csv' && invalido) return;
    setErrorArchivo('');
    try {
      const archivo = formato === 'xlsx'
        ? await generarExcelAbonosNomina(abonos)
        : generarArchivoAbonosNomina(formato === 'csv' ? csv : abonos, formato);
      const url = URL.createObjectURL(archivo);
      const enlace = document.createElement('a');
      enlace.href = url;
      const nombre = `abonos-nomina-${codigo.replace(/[^\w-]/g, '-')}`;
      const archivoCsv = sueldo ? 'abonos-nomina-quincenal' + (codigo === 'varias-empresas' ? '-varias-empresas' : '') : nombre;
      if (formato === 'csv') enlace.download = archivoCsv + '.csv';
      else enlace.download = `${nombre}.${formato}`;
      enlace.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setErrorArchivo(error instanceof Error ? error.message : 'No se pudo generar el archivo bancario.');
    }
  }

  return (
    <section aria-label="Datos bancarios de la nómina" className="card" style={{ marginBottom: '.75rem' }}>
      {sueldo && <p role="status">CSV quincenal · Sin recibo se usa el 50 % del sueldo mensual. Los recibos se incluyen por su neto completo. Excel y TXT mantienen los importes originales.</p>}
      <SelectorTasaCsv estado={cambio} referencias={referencias} />
      {cambio.tasa && invalido && csv.length > 0 ? <p role="alert">Revisa los abonos sin base positiva para el CSV.</p> : null}
      <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.5rem' }}>
        <strong>{mixto ? 'Nómina y sueldo quincenal' : sueldo ? 'Sueldo quincenal en Bs' : 'Abonos de ' + codigo}</strong>
        <span>{abonos.length} seleccionados · CSV {invalido ? '—' : 'Bs ' + bs(csv.reduce((total, a) => total + Math.round(a.montoBs * 100), 0) / 100)}</span>
        <button type="button" className="btn btn-sm btn-primary" disabled={invalido} onClick={() => void descargar('csv')}>CSV bancario para cargar al banco{sueldo && (mixto ? ' · Quincena mixta' : ' · Quincena')}</button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={!abonos.length} onClick={() => void descargar('txt')}>TXT bancario{sueldo && (mixto ? ' · Mixto' : ' · Sueldo 100%')}</button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={!abonos.length} onClick={() => void descargar('xlsx')}>Excel (.xlsx){sueldo && (mixto ? ' · Mixto' : ' · Sueldo 100%')}</button>
      </div>
      <div style={{display:'flex', gap:'.6rem', flexWrap:'wrap'}}>
        {[...resumen].map(([empresa, grupo]) => <span className="badge" key={empresa}>
          {empresa} · {grupo.incluidos} incluidos · {grupo.revisar} por revisar
        </span>)}
      </div>
      {!filas.length && <p role="status">No hay empleados activos con pagos para este filtro.</p>}
      <p className="muted">Solo empleados activos. La cuenta, el nombre y el documento del beneficiario provienen de Transferencia · Bs.{!sueldo && ' El monto corresponde a la nómina del trabajador.'}</p>
      {!!incompletos && <p className="muted">{incompletos} abono(s) requieren revisión y quedan fuera del archivo.</p>}
      {errorArchivo && <p role="alert">{errorArchivo}</p>}
      <div className="table-wrap" style={{ maxHeight: '14rem', overflow: 'auto' }}>
        <table className="table">
          <thead><tr><th>Incluir</th><th>Trabajador</th><th>Titular de la cuenta</th><th>Cuenta</th><th>Original (Bs)</th>{(sueldo || cambio.tasa !== null) && <th>CSV (Bs)</th>}</tr></thead>
          <tbody>
            {filas.map(({ renglon, abono, error, montoCsv }) => (
              <tr key={renglon.id}>
                <td><input type="checkbox" aria-label={`Incluir ${renglon.nombre}`} disabled={!abono}
                  checked={!!abono && !excluidos.has(renglon.id)}
                  onChange={event => {
                    const incluir = event.target.checked;
                    setExcluidos(anterior => {
                      const siguientes = new Set(anterior);
                      if (incluir) siguientes.delete(renglon.id);
                      else siguientes.add(renglon.id);
                      return siguientes;
                    });
                  }} /></td>
                <td>{renglon.nombre}<br /><small>{porId.get(renglon.personal_id ?? '')?.empresa}{mixto && ('montoBsReporte' in renglon ? ' · Quincena' : ' · Nómina')}</small></td>
                {abono ? <><td>{abono.beneficiario}<br /><small>{abono.tipoDocumento}-{abono.numeroDocumento}</small></td><td>{abono.cuenta}</td><td>{bs(abono.montoBs)}</td>{(sueldo || cambio.tasa !== null) && <td>{montoCsv > 0 ? bs(montoCsv) : '—'}</td>}</> : <td colSpan={!sueldo && cambio.tasa === null ? 3 : 4}>{error}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
