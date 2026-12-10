import type { Usuario, Orden } from '@/shared/lib/types';
import type { RolePermisos } from '@/modules/usuarios/permisos.repository';
import { esUsuarioActivoParaMencion } from '@/modules/pedidos/chatMenciones';

export interface ParticipanteCompras { usuario: Usuario; link: string }
/** Capacidades estables: renombrar departamentos no cambia quién puede coordinar compras. */
export function participaCompras(u: Usuario, permisos: Partial<RolePermisos>, soloTelefono: boolean): boolean {
  if (!esUsuarioActivoParaMencion(u) || !u.email) return false;
  if (u.role === 'admin') return true;
  const p = permisos.pedidos;
  return !soloTelefono && !!p && (p.full || (p.lectura && p.escritura));
}
export interface ReferenciaDelivery { codigo: string; label: string; sublabel: string; tipo: 'orden'; textoInsercion?: string }
const descripcion = (v: string) => v.replace(/@/g, '＠').replace(/#/g, '＃');
export function referenciasDelivery(orden: Pick<Orden, 'codigo' | 'oc_codigo' | 'items' | 'proveedor_id' | 'almacen_destino'>,
  proveedor?: { nombre?: string | null; direccion?: string | null } | null): ReferenciaDelivery[] {
  const refs: ReferenciaDelivery[] = [];
  for (const codigo of new Set([orden.oc_codigo, orden.codigo].filter((c): c is string => !!c))) {
    refs.push({ codigo, label: codigo, sublabel: 'Esta orden', tipo: 'orden' });
  }
  (orden.items ?? []).forEach((item, i) => {
    const codigo = `ITEM-${i + 1}`;
    refs.push({ codigo, label: item.nombre, sublabel: 'Ítem de esta orden', tipo: 'orden', textoInsercion: `${codigo} (${descripcion(item.nombre)})` });
  });
  if (orden.proveedor_id) refs.push({ codigo: 'PROVEEDOR', label: proveedor?.nombre || 'Proveedor de esta orden', sublabel: 'Esta orden', tipo: 'orden', textoInsercion: `PROVEEDOR (${descripcion(proveedor?.nombre || 'proveedor de esta orden')})` });
  const ubicacion = [orden.almacen_destino, proveedor?.direccion].filter(Boolean).join(' · ');
  if (ubicacion) refs.push({ codigo: 'UBICACION', label: ubicacion, sublabel: 'Esta orden', tipo: 'orden', textoInsercion: `UBICACION (${descripcion(ubicacion)})` });
  return refs;
}
const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Solo identidades verificadas; nunca resuelve correos arbitrarios ni nombres históricos. */
export function validarTextoDelivery(texto: string, participantes: ParticipanteCompras[], refs: ReferenciaDelivery[]): ParticipanteCompras[] {
  const aliases = new Map<string, ParticipanteCompras[]>();
  for (const p of participantes) {
    for (const alias of new Set([p.usuario.email, `${p.usuario.nombre} ${p.usuario.apellido || ''}`.trim()].map(norm).filter(Boolean))) {
      aliases.set(alias, [...(aliases.get(alias) ?? []), p]);
    }
  }
  const permitidos = [...aliases.entries()].filter(([, ps]) => ps.length === 1).sort((a,b) => b[0].length-a[0].length);
  const encontrados = new Map<string, ParticipanteCompras>();
  let restante = norm(texto);
  for (const [alias, [p]] of permitidos) {
    const re = new RegExp(`(^|[\\s(])@${escapeRegex(alias)}(?=$|[\\s,;!?) ]|\\.(?=\\s|$))`, 'g');
    restante = restante.replace(re, (_m, inicio: string) => { encontrados.set(p.usuario.email.toLowerCase(), p); return inicio; });
  }
  if (/(?:^|[\s(])@\S/.test(restante)) throw new Error('Desde Delivery solo puedes mencionar a participantes habilitados de Compras. Elige una persona de la lista.');
  const codigos = new Set(refs.map(r => r.codigo.toUpperCase()));
  for (const m of texto.matchAll(/(?:^|[\s(])#([\p{L}\p{N}_-]+)/gu)) {
    if (!codigos.has(m[1].toUpperCase())) throw new Error('Solo puedes referenciar esta orden, sus ítems, proveedor o ubicación.');
  }
  return [...encontrados.values()];
}
