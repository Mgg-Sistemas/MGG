import { labelBanco } from '@/shared/lib/bancos';
import { leerCuentas } from './datosBancarios';

export const COLUMNAS_CUENTAS_BANCARIAS = [
  { clave: 'banco_cuenta', etiqueta: 'Banco', anchoExcel: 25 },
  { clave: 'numero_cuenta', etiqueta: 'Número de cuenta', anchoExcel: 26 },
  { clave: 'tipo_cuenta', etiqueta: 'Tipo de cuenta', anchoExcel: 18 },
  { clave: 'titular_cuenta', etiqueta: 'Titular de la cuenta', anchoExcel: 26 },
] as const;

export type CuentaReporte = Record<typeof COLUMNAS_CUENTAS_BANCARIAS[number]['clave'], string>;

function digitos(valor: unknown) {
  return typeof valor === 'string' ? valor.replace(/\D/g, '') : '';
}

function tipoCuenta(tipo: unknown) {
  switch (tipo) {
    case 'corriente': return 'Corriente';
    case 'ahorro': return 'Ahorro';
    case 'CCVI': return 'Nómina (CCVI)';
    case 'VI01': return 'Personal (VI01)';
    default: return '';
  }
}

export function cuentasParaReporte(datosPago: unknown, leerFicha: (datos: unknown) => { numero?: string | null; tipo?: string | null }): CuentaReporte[] {
  if (typeof datosPago === 'string') {
    try {
      datosPago = JSON.parse(datosPago);
    } catch {
      return [];
    }
  }

  const cuentas = leerCuentas(datosPago)
    .filter(cuenta => cuenta.tipo === 'transferencia')
    .sort((a, b) => Number(Boolean(b.principal)) - Number(Boolean(a.principal)))
    .flatMap(cuenta => {
      const numero = digitos(cuenta.cuenta);
      if (!numero) return [];
      return [{
        banco_cuenta: labelBanco(cuenta.banco || numero.slice(0, 4)),
        numero_cuenta: numero,
        tipo_cuenta: tipoCuenta(cuenta.tipo_cuenta),
        titular_cuenta: typeof cuenta.titular === 'string' ? cuenta.titular.trim() : '',
      }];
    });

  const ficha = leerFicha(datosPago);
  const numero = digitos(ficha.numero);
  if (numero.length === 20) {
    const existente = cuentas.find(cuenta => cuenta.numero_cuenta === numero);
    if (existente) {
      existente.tipo_cuenta ||= tipoCuenta(ficha.tipo);
    } else {
      cuentas.push({
        banco_cuenta: labelBanco(numero.slice(0, 4)),
        numero_cuenta: numero,
        tipo_cuenta: tipoCuenta(ficha.tipo),
        titular_cuenta: '',
      });
    }
  }
  const numeros = new Set<string>();
  return cuentas.filter(({ numero_cuenta }) => {
    if (numeros.has(numero_cuenta)) return false;
    numeros.add(numero_cuenta);
    return true;
  });
}

export function columnasDeCuentas(cuentas: readonly CuentaReporte[]): CuentaReporte {
  const valores = (clave: keyof CuentaReporte) =>
    cuentas.some(cuenta => cuenta[clave]) ? cuentas.map(cuenta => cuenta[clave] || '—').join(' / ') : '';
  return {
    banco_cuenta: valores('banco_cuenta'),
    numero_cuenta: valores('numero_cuenta'),
    tipo_cuenta: valores('tipo_cuenta'),
    titular_cuenta: valores('titular_cuenta'),
  };
}

const normalizar = (texto: string) => texto.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function coincideBusquedaCuentas(cuentas: readonly CuentaReporte[], busqueda: string): boolean {
  const texto = normalizar(busqueda);
  if (!texto) return false;
  const terminos = (/^[\d\s.-]+$/.test(texto) ? [digitos(texto)] : texto.split(/\s+/))
    .map(termino => /^\d[\d.-]+$/.test(termino) ? digitos(termino) : termino)
    .filter(Boolean);
  return terminos.length > 0 && cuentas.some(cuenta => {
    const valores = Object.values(cuenta).map(normalizar);
    return terminos.every(termino => valores.some(valor => valor.includes(termino)));
  });
}

/** Celda CSV para abrir en Excel: solo los 20 dígitos validados se convierten en texto literal. */
export function celdaCuentaCsvExcel(cuenta: string): string | null {
  return /^\d{20}$/.test(cuenta) ? `"=""${cuenta}"""` : null;
}
