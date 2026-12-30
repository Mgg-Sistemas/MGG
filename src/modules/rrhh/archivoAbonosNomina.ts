export interface AbonoNomina {
  tipoDocumento: string;
  numeroDocumento: string;
  cuenta: string;
  beneficiario: string;
  montoBs: number;
}

const ENCABEZADO = 'Tipo Documento;Nro Documento;Cuenta;Nombre Beneficiario;Monto';

export function documentoAbonoNomina(documento: string) {
  const texto = documento.toUpperCase().replace(/[.\s-]/g, '');
  const partes = /^([VEJPG])?(\d{6,12})$/.exec(texto);
  return partes ? { tipoDocumento: partes[1] || 'V', numeroDocumento: partes[2] } : null;
}

export function textoAbonosNomina(abonos: readonly AbonoNomina[]): string {
  if (!abonos.length) throw new Error('Selecciona al menos un abono de nómina.');
  const cuerpo = abonos.map((abono, indice) => {
    const { tipoDocumento, numeroDocumento, cuenta, montoBs } = abono;
    const beneficiario = abono.beneficiario.trim().normalize('NFC').toUpperCase().replace(/\s+/g, ' ');
    if (!/^[VEJPG]$/.test(tipoDocumento) || !/^\d{6,12}$/.test(numeroDocumento) ||
        !/^\d{20}$/.test(cuenta) || !/^[A-ZÁÉÍÓÚÜÑ .'-]+$/.test(beneficiario) ||
        !Number.isFinite(montoBs) || Math.round(montoBs * 100) <= 0) {
      throw new Error(`Revisa el documento, la cuenta, el nombre y el monto del abono ${indice + 1}.`);
    }
    return [tipoDocumento, numeroDocumento, cuenta, beneficiario, montoBs.toFixed(2).replace('.', ',')].join(';');
  });
  return [ENCABEZADO, ...cuerpo, ''].join('\r\n');
}

export function generarArchivoAbonosNomina(abonos: readonly AbonoNomina[], formato: 'csv' | 'txt') {
  const texto = textoAbonosNomina(abonos);
  // El modelo usa caracteres Windows-1252 sin BOM. Los caracteres admitidos
  // arriba comparten los mismos bytes con Latin-1, incluida la Ñ.
  const bytes = Uint8Array.from(texto, caracter => caracter.charCodeAt(0));
  return new Blob([bytes], { type: formato === 'csv' ? 'text/csv;charset=windows-1252' : 'text/plain;charset=windows-1252' });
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
