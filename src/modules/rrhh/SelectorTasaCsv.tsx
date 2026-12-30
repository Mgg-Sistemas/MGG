import { useState } from 'react';

export type ReferenciasCsv = { bcv: number; usdt: number; euro: number };
const etiquetas = { bcv: 'Dólar BCV', usdt: 'USDT', euro: 'Euro BCV' };
const tipos = Object.keys(etiquetas) as (keyof ReferenciasCsv)[];
type Tipo = keyof ReferenciasCsv | 'original' | 'manual';
const formato = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 8 });

export function leerTasaCsv(valor: string): number {
  const texto = valor.trim();
  if (!/^(?:\d+(?:[.,]\d{1,8})?|\d{1,3}(?:\.\d{3})+,\d{1,8})$/.test(texto)) return 0;
  const n = Number(texto.includes(',') ? texto.replace(/\./g, '').replace(',', '.') : texto);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// El neto de un recibo ya es quincenal. Solo se prorratea el sueldo de ficha.
export function importeCsv(original: number, base: number, tasa: number | null, origen: 'recibo' | 'mensual' = 'recibo') {
  if (tasa === null && origen === 'recibo') return original;
  const valor = (tasa === null ? original : base * tasa) / (origen === 'mensual' ? 2 : 1);
  if (!(valor > 0) || (tasa !== null && !(tasa > 0))) return 0;
  const centimos = Math.round((valor + Number.EPSILON * valor) * 100);
  return Number.isSafeInteger(centimos) ? centimos / 100 : 0;
}

export function useTasaCsv() {
  const [tipo, elegir] = useState<Tipo>('original');
  const [manual, escribir] = useState('');
  const [fija, fijar] = useState(0);
  const tasa = tipo === 'original' ? null : tipo === 'manual' ? leerTasaCsv(manual) : fija;
  return { tipo, tasa, manual, escribir, elegir, fijar };
}

export function SelectorTasaCsv({ estado, referencias }: {
  estado: ReturnType<typeof useTasaCsv>;
  referencias: ReferenciasCsv;
}) {
  const { tipo, tasa, manual, elegir, fijar, escribir } = estado;
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.75rem', alignItems: 'center', marginBottom: '.75rem' }}>
    <label style={{ display: 'grid', gap: '.25rem' }}>Tasa del CSV bancario
      <select className="select rounded-lg border px-3 py-2" value={tipo} onChange={e => {
        const siguiente = e.target.value as Tipo;
        elegir(siguiente);
        if (siguiente !== 'original' && siguiente !== 'manual') fijar(referencias[siguiente]);
      }}>
        <option value="original">Monto original en Bs</option>
        {tipos.map(k => {
          const valor = tipo === k ? tasa || 0 : referencias[k];
          const disponible = Number.isFinite(valor) && valor > 0;
          return <option key={k} value={k} disabled={!disponible}>{etiquetas[k]} · {disponible ? formato(valor) : 'Sin tasa'}</option>;
        })}
        <option value="manual">Tasa personalizada</option>
      </select>
    </label>
    {tipo === 'manual' && <label style={{ display: 'grid', gap: '.25rem' }}>Tasa personalizada (Bs)
      <input className="input rounded-lg border px-3 py-2" inputMode="decimal" value={manual} placeholder="Ej. 1.025,50"
        aria-invalid={!tasa} onChange={e => escribir(e.target.value)} />
    </label>}
    {tasa !== null && (tasa > 0
      ? <small role="status">Solo CSV · Base de nómina × {formato(tasa)} Bs. Los demás formatos conservan el monto original.</small>
      : <span role="alert">Ingresa una tasa válida mayor que cero.</span>)}
  </div>;
}
