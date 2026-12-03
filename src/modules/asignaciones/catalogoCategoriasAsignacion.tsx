import { useEffect, useState } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { SearchSelect, type SearchOption } from '@/shared/ui/SearchSelect';
import { mensajeError } from '@/shared/lib/errores';
import { toast } from '@/shared/ui/Toast';

interface CategoriaGuardada { alcance: string; nombre: string }
const prefijo = 'personalizada:';

export function useCategoriasAsignacion() {
  const [catalogo, setCatalogo] = useState<CategoriaGuardada[]>([]);
  useEffect(() => {
    let vigente = true;
    void supabase.from('asignaciones_categorias').select('alcance,nombre').order('nombre')
      .then(({ data, error }) => {
        if (!vigente) return;
        if (error) toast(mensajeError(error, 'No se pudieron cargar las categorías'), 'error');
        else setCatalogo(data ?? []);
      });
    return () => { vigente = false; };
  }, []);
  async function guardar(alcance: string, nombre: string) {
    const valor = nombre.trim().replace(/\s+/g, ' ').toUpperCase();
    if (!valor || valor.length > 80) throw new Error('La categoría debe contener entre 1 y 80 caracteres.');
    const fila = { alcance, nombre: valor };
    const { error } = await supabase.from('asignaciones_categorias').upsert(fila, { onConflict: 'alcance,nombre', ignoreDuplicates: true });
    if (error) throw error;
    setCatalogo((antes) => antes.some((c) => c.alcance === alcance && c.nombre === valor)
      ? antes : [...antes, fila].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));
    return fila;
  }
  return { catalogo, guardar };
}

export function SelectorCategoriaAsignacion({ id, opciones, catalogo, crear, alcance, base, nombre, onChange }: {
  id?: string; opciones: SearchOption[]; catalogo: CategoriaGuardada[];
  crear: (alcance: string, nombre: string) => Promise<CategoriaGuardada>;
  alcance: string; base: string; nombre?: string | null;
  onChange: (base: string, nombre: string | null, alcance?: string) => void;
}) {
  const [guardando, setGuardando] = useState(false);
  const actual = nombre ? prefijo + alcance + ':' + nombre : base;
  const opcionesGuardadas = catalogo.map((fila) => ({
    value: prefijo + fila.alcance + ':' + fila.nombre,
    label: fila.nombre,
  }));
  if (nombre && !opcionesGuardadas.some((o) => o.value === actual)) opcionesGuardadas.push({ value: actual, label: nombre });
  async function elegir(valor: string) {
    if (opciones.some((o) => o.value === valor)) { onChange(valor, null); return; }
    const previa = catalogo.find((c) => prefijo + c.alcance + ':' + c.nombre === valor);
    if (previa) { onChange(base, previa.nombre, previa.alcance); return; }
    if (valor === actual || guardando) return;
    setGuardando(true);
    try {
      const fila = await crear(alcance, valor);
      onChange(base, fila.nombre, fila.alcance);
    } catch (e) { toast(mensajeError(e, 'No se pudo crear la categoría'), 'error'); }
    finally { setGuardando(false); }
  }
  return <SearchSelect id={id} value={actual} options={[...opciones, ...opcionesGuardadas]} allowCreate disabled={guardando}
    onChange={(valor) => void elegir(valor)} placeholder={guardando ? 'Guardando categoría…' : 'Buscar o crear categoría…'} />;
}

const OPERADORAS = ['DIGITEL', 'MOVISTAR', 'MOVILNET'];

export function CamposTelefonia({ linea, serial, operadora, requerida, onChange }: {
  linea: string; serial: string; operadora: string; requerida: boolean;
  onChange: (campo: 'numero_linea' | 'serial_linea' | 'operador', valor: string) => void;
}) {
  return <>
    <label className="form-row" style={{ flex: '1 1 180px' }}>N.º de teléfono{requerida ? ' *' : ''}
      <input className="input mono" type="tel" value={linea} onChange={(e) => onChange('numero_linea', e.target.value)} placeholder="0412-1234567" />
    </label>
    <label className="form-row" style={{ flex: '1 1 180px' }}>Serial de la línea (SIM)
      <input className="input mono" value={serial} onChange={(e) => onChange('serial_linea', e.target.value)} />
    </label>
    <label className="form-row" style={{ flex: '1 1 150px' }}>Operadora
      <select className="select" value={operadora} onChange={(e) => onChange('operador', e.target.value)}>
        <option value="">Selecciona…</option>
        {OPERADORAS.map((o) => <option key={o}>{o}</option>)}
        {operadora && !OPERADORAS.includes(operadora) && <option>{operadora}</option>}
      </select>
    </label>
  </>;
}
