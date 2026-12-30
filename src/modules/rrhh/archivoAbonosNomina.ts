/** Se aplica al archivo bancario, sin alterar la nómina histórica. */
export function activoParaAbono(persona: { activo: boolean } | null | undefined): boolean {
  return persona?.activo === true;
}

export interface AbonoNomina {
  tipoDocumento: string;
  numeroDocumento: string;
  cuenta: string;
  beneficiario: string;
  montoBs: number;
}

const COLUMNAS = ['Tipo Documento', 'Nro Documento', 'Cuenta', 'Nombre Beneficiario', 'Monto'];

function textoMonto(monto: number): string {
  const [entero, decimales] = monto.toFixed(2).split('.');
  return `${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${decimales}`;
}

export function documentoAbonoNomina(documento: string) {
  const texto = documento.toUpperCase().replace(/[.\s-]/g, '');
  const partes = /^([VEJPG])?(\d{6,12})$/.exec(texto);
  return partes ? { tipoDocumento: partes[1] || 'V', numeroDocumento: partes[2] } : null;
}

type CuentaParaAbono = {
  tipo: string;
  cuenta?: string | null;
  titular?: string | null;
  cedula?: string | null;
  principal?: boolean;
};

export function resolverTitularAbonoNomina(
  cuentaNomina: string | null | undefined,
  cuentas: readonly CuentaParaAbono[],
): { titular: Omit<AbonoNomina, 'montoBs'>; error?: never } | { titular?: never; error: string } {
  const digitos = (valor: unknown) => typeof valor === 'string' ? valor.replace(/\D/g, '') : '';
  const preferida = digitos(cuentaNomina);
  // La tarjeta Transferencia · Bs es la fuente del beneficiario. La cuenta
  // antigua solo distingue entre tarjetas cuando ninguna es principal.
  const transferencias = cuentas.filter(c => c.tipo === 'transferencia');
  const principales = transferencias.filter(c => c.principal);
  const candidatas = principales.length ? principales : transferencias;
  const numeros = new Set(candidatas.map(c => digitos(c.cuenta)));
  if (!numeros.size) return { error: 'Registra una transferencia en Bs con los datos del titular.' };
  const cuenta = numeros.size === 1 ? digitos(candidatas[0].cuenta)
    : !principales.length && numeros.has(preferida) ? preferida : '';
  if (!cuenta && numeros.size > 1) return { error: 'Selecciona la transferencia principal para este abono.' };
  if (cuenta.length !== 20) return { error: 'La transferencia en Bs debe tener una cuenta de 20 dígitos.' };
  const registrados = new Map<string, Omit<AbonoNomina, 'montoBs'>>();
  for (const registro of transferencias) {
    if (digitos(registro.cuenta) !== cuenta) continue;
    const beneficiario = typeof registro.titular === 'string' ? registro.titular.trim().replace(/\s+/g, ' ') : '';
    const documento = documentoAbonoNomina(typeof registro.cedula === 'string' ? registro.cedula : '');
    if (documento && beneficiario) {
      registrados.set(`${documento.tipoDocumento}${documento.numeroDocumento}:${beneficiario.normalize('NFC').toUpperCase()}`,
        { ...documento, cuenta, beneficiario });
    }
  }
  if (registrados.size > 1) return { error: 'La cuenta tiene datos de titular distintos. Revisa la ficha bancaria.' };
  const titular = registrados.values().next().value;
  return titular ? { titular } : { error: 'Registra el nombre y la cédula o RIF del titular en la transferencia de esta cuenta.' };
}

function filasAbonosNomina(abonos: readonly AbonoNomina[]) {
  if (!abonos.length) throw new Error('Selecciona al menos un abono de nómina.');
  return abonos.map((abono, indice) => {
    const { tipoDocumento, numeroDocumento, cuenta, montoBs } = abono;
    const beneficiario = abono.beneficiario.trim().normalize('NFC').toUpperCase().replace(/\s+/g, ' ');
    if (!/^[VEJPG]$/.test(tipoDocumento) || !/^\d{6,12}$/.test(numeroDocumento) ||
        !/^\d{20}$/.test(cuenta) || !/^[A-ZÁÉÍÓÚÜÑ .'-]+$/.test(beneficiario) ||
        !Number.isSafeInteger(Math.round(montoBs * 100)) || Math.round(montoBs * 100) <= 0) {
      throw new Error(`Revisa el documento, la cuenta, el nombre y el monto del abono ${indice + 1}.`);
    }
    return [tipoDocumento, numeroDocumento, cuenta, beneficiario, Math.round(montoBs * 100) / 100] as const;
  });
}

export function textoAbonosNomina(abonos: readonly AbonoNomina[]): string {
  const cuerpo = filasAbonosNomina(abonos).map(([tipo, documento, cuenta, nombre, monto]) =>
    [tipo, documento, cuenta, nombre, textoMonto(monto)].join(';'));
  return [COLUMNAS.join(';'), ...cuerpo, ''].join('\r\n');
}

export function generarArchivoAbonosNomina(abonos: readonly AbonoNomina[], formato: 'csv' | 'txt') {
  const texto = textoAbonosNomina(abonos);
  // El modelo usa caracteres Windows-1252 sin BOM. Los caracteres admitidos
  // arriba comparten los mismos bytes con Latin-1, incluida la Ñ.
  const bytes = Uint8Array.from(texto, caracter => caracter.charCodeAt(0));
  return new Blob([bytes], { type: formato === 'csv' ? 'text/csv;charset=windows-1252' : 'text/plain;charset=windows-1252' });
}

export function generarCsvAbonosParaExcel(abonos: readonly AbonoNomina[]): Blob {
  // Excel infiere tipos incluso con campos CSV entre comillas. Estas fórmulas
  // contienen solo literales construidos a partir de cuenta y monto validados.
  const textoExcel = (valor: string) => `"=""${valor}"""`;
  const cuerpo = filasAbonosNomina(abonos).map(([tipo, documento, cuenta, nombre, monto]) =>
    [tipo, textoExcel(documento), textoExcel(cuenta), nombre, textoExcel(textoMonto(monto))].join(';'));
  return new Blob(['\uFEFF', [COLUMNAS.join(';'), ...cuerpo, ''].join('\r\n')], { type: 'text/csv;charset=utf-8' });
}

export async function generarExcelAbonosNomina(abonos: readonly AbonoNomina[]): Promise<Blob> {
  const filas = filasAbonosNomina(abonos);
  const { default: XLSX } = await import('xlsx-js-style');
  const hoja = XLSX.utils.aoa_to_sheet([COLUMNAS, ...filas.map(([tipo, documento, cuenta, nombre, monto]) =>
    [tipo, documento, cuenta, nombre, textoMonto(monto)])]);
  hoja['!cols'] = [17, 17, 26, 38, 19].map(wch => ({ wch }));
  for (let index = 2; index <= filas.length + 1; index++) {
    for (const columna of ['A', 'B', 'C', 'D', 'E']) hoja[`${columna}${index}`].z = '@';
  }
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, 'Abonos de nómina');
  return new Blob([XLSX.write(libro, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function montoAbonoNominaBs(renglon: {
  estado: 'por_pagar' | 'pagada';
  moneda_pago?: string | null;
  monto_pagado?: number | null;
  neto_usd: number;
}, tasaRegistrada: number | null | undefined): number {
  if (renglon.estado === 'pagada') {
    const moneda = renglon.moneda_pago?.toUpperCase();
    return moneda === 'BS' || moneda === 'VES' ? Number(renglon.monto_pagado ?? 0) : 0;
  }
  return Math.round(Number(renglon.neto_usd) * Number(tasaRegistrada ?? 0) * 100) / 100;
}
