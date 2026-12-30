import type { Personal } from '@/shared/lib/types';
import { useState } from 'react';
import { documentoAbonoNomina, generarArchivoAbonosNomina, generarCsvAbonosParaExcel, generarExcelAbonosNomina, montoAbonoNominaBs, textoAbonosNomina, type AbonoNomina } from './archivoAbonosNomina';
import { leerCuentas } from './datosBancarios';

type Renglon = { id: string; nombre: string; personal_id?: string | null } & (
  { montoBsReporte: number } |
  (Parameters<typeof montoAbonoNominaBs>[0] & { tasa_bs?: number | null })
);

function prepararAbono(renglon: Renglon, persona: Personal | undefined, cuentaNomina: string | null | undefined, tasaPeriodo: number | null | undefined) {
  if (!persona) return { error: 'El pago no tiene una ficha disponible.' };
  const ficha = cuentaNomina?.replace(/\D/g, '') || '';
  let datos: unknown = persona.datos_pago;
  if (typeof datos === 'string') {
    try { datos = JSON.parse(datos); } catch { datos = null; }
  }
  const numero = (valor?: string | null) => typeof valor === 'string' ? valor.replace(/\D/g, '') : '';
  const cuentas = leerCuentas(datos).filter(cuenta => cuenta.tipo === 'transferencia' && /^\d{20}$/.test(numero(cuenta.cuenta)));
  const principal = ficha.length === 20
    ? cuentas.find(cuenta => numero(cuenta.cuenta) === ficha)
    : cuentas.find(cuenta => cuenta.principal) ?? (cuentas.length === 1 ? cuentas[0] : undefined);
  const cuenta = ficha.length === 20 ? ficha : numero(principal?.cuenta);
  if (!cuenta) return { error: 'Falta una cuenta de nómina o una cuenta de transferencia principal de 20 dígitos.' };

  const beneficiario = principal?.titular?.trim() || renglon.nombre;
  const normalizar = (texto: string) => texto.toUpperCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^A-Z]/g, '');
  const documento = principal?.cedula?.trim() ||
    (normalizar(beneficiario) === normalizar(renglon.nombre) ? persona.cedula : '');
  const identidad = documentoAbonoNomina(documento || '');
  if (!identidad) return { error: 'Falta un documento válido del titular de la cuenta.' };

  const montoBs = 'montoBsReporte' in renglon
    ? renglon.montoBsReporte
    : montoAbonoNominaBs(renglon, Number(renglon.tasa_bs) > 0 ? renglon.tasa_bs : tasaPeriodo);
  if (!(montoBs > 0)) return { error: 'El pago no tiene un monto positivo en Bs o una tasa registrada para convertirlo.' };
  const abono: AbonoNomina = { ...identidad, cuenta, beneficiario, montoBs };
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
  const [excluidos, setExcluidos] = useState<Set<string>>(() => new Set());
  const [errorArchivo, setErrorArchivo] = useState('');
  const porId = new Map(personas.map(persona => [persona.id, persona]));
  const filas = renglones.map(renglon => {
    const persona = porId.get(renglon.personal_id || '');
    return { renglon, ...prepararAbono(renglon, persona, persona ? cuentaNomina(persona) : null, tasa) };
  });
  const abonos = filas.flatMap(fila => fila.abono && !excluidos.has(fila.renglon.id) ? [fila.abono] : []);
  const incompletos = filas.length - filas.filter(fila => fila.abono).length;
  const bs = (monto: number) => monto.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  async function descargar(formato: 'csv' | 'csv-excel' | 'txt' | 'xlsx') {
    setErrorArchivo('');
    try {
      const archivo = formato === 'xlsx'
        ? await generarExcelAbonosNomina(abonos)
        : formato === 'csv-excel' ? generarCsvAbonosParaExcel(abonos) : generarArchivoAbonosNomina(abonos, formato);
      const url = URL.createObjectURL(archivo);
      const enlace = document.createElement('a');
      enlace.href = url;
      const nombre = `abonos-nomina-${codigo.replace(/[^\w-]/g, '-')}`;
      enlace.download = formato === 'csv-excel' ? `${nombre}-excel.csv` : `${nombre}.${formato}`;
      enlace.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setErrorArchivo(error instanceof Error ? error.message : 'No se pudo generar el archivo bancario.');
    }
  }

  return (
    <section aria-label="Datos bancarios de la nómina" className="card" style={{ marginBottom: '.75rem' }}>
      <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.5rem' }}>
        <strong>Abonos de {codigo}</strong>
        <span>{abonos.length} seleccionados · Bs {bs(abonos.reduce((total, abono) => total + abono.montoBs, 0))}</span>
        <button type="button" className="btn btn-sm btn-primary" disabled={!abonos.length} onClick={() => void descargar('csv-excel')}>CSV para abrir en Excel</button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={!abonos.length} onClick={() => void descargar('csv')}>CSV para cargar al banco</button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={!abonos.length} onClick={() => void descargar('txt')}>TXT bancario</button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={!abonos.length} onClick={() => void descargar('xlsx')}>Excel bancario</button>
      </div>
      {!!incompletos && <p className="muted">{incompletos} abono(s) requieren revisión y quedan fuera del archivo.</p>}
      {errorArchivo && <p role="alert">{errorArchivo}</p>}
      <div className="table-wrap" style={{ maxHeight: '14rem', overflow: 'auto' }}>
        <table className="table">
          <thead><tr><th>Incluir</th><th>Trabajador</th><th>Cuenta</th><th>Monto (Bs)</th></tr></thead>
          <tbody>
            {filas.map(({ renglon, abono, error }) => (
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
                <td>{renglon.nombre}</td>
                {abono ? <><td>{abono.cuenta}</td><td>{bs(abono.montoBs)}</td></> : <td colSpan={2}>{error}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
