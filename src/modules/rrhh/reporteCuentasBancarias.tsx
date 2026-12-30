import { labelBanco } from '@/shared/lib/bancos';
import { leerCuentas } from './datosBancarios';

export const COLUMNAS_CUENTAS_BANCARIAS = [
  { clave: 'banco_cuenta', etiqueta: 'Banco', anchoExcel: 25 },
  { clave: 'numero_cuenta', etiqueta: 'Número de cuenta', anchoExcel: 26 },
  { clave: 'tipo_cuenta', etiqueta: 'Tipo de cuenta', anchoExcel: 18 },
  { clave: 'titular_cuenta', etiqueta: 'Titular de la cuenta', anchoExcel: 26 },
] as const;

export type CuentaReporte = Record<typeof COLUMNAS_CUENTAS_BANCARIAS[number]['clave'], string>;
export type FiltroCuentas = Partial<CuentaReporte>;
export const FILTRO_CUENTAS_VACIO: FiltroCuentas = {};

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

export function filtrarCuentasReporte(cuentas: readonly CuentaReporte[], filtro: FiltroCuentas): CuentaReporte[] {
  const banco = normalizar(filtro.banco_cuenta ?? '');
  const tipo = normalizar(filtro.tipo_cuenta ?? '');
  const titular = normalizar(filtro.titular_cuenta ?? '');
  const numero = digitos(filtro.numero_cuenta);
  return cuentas.filter(cuenta =>
    normalizar(cuenta.banco_cuenta).includes(banco) &&
    normalizar(cuenta.tipo_cuenta).includes(tipo) &&
    normalizar(cuenta.titular_cuenta).includes(titular) &&
    (!filtro.numero_cuenta?.trim() || Boolean(numero && cuenta.numero_cuenta.includes(numero))),
  );
}

export function FiltrosCuentasBancarias({ value, onChange }: { value: FiltroCuentas; onChange: (filtro: FiltroCuentas) => void }) {
  return (
    <div role="group" aria-label="Filtros de datos bancarios" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '.65rem', marginBottom: '1rem' }}>
      {COLUMNAS_CUENTAS_BANCARIAS.map(({ clave, etiqueta }) => (
          <label key={clave} style={{ display: 'grid', gap: '.3rem' }}>
            <span className="muted">{etiqueta}</span>
            <input
              className="input"
              type="search"
              inputMode={clave === 'numero_cuenta' ? 'numeric' : undefined}
              value={value[clave] ?? ''}
              onChange={event => onChange({ ...value, [clave]: event.target.value })}
            />
          </label>
      ))}
    </div>
  );
}
