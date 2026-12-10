import { supabase } from '@/shared/lib/supabase';
import { listUsuarios } from '@/modules/usuarios/usuarios.repository';
import { listRoles } from '@/modules/usuarios/roles.repository';
import { defaultsFor, loadPermisos, loadRolePermisos } from '@/modules/usuarios/permisos.repository';
import type { Orden } from '@/shared/lib/types';
import { participaCompras, referenciasDelivery, type ParticipanteCompras } from './chatDeliveryScope';

/** Sin listas históricas ni destinatarios no verificables en caso de error. */
export async function cargarParticipantesCompras(ordenId: string): Promise<ParticipanteCompras[]> {
  const [usuarios, permisos, roles] = await Promise.all([listUsuarios(), loadPermisos(), listRoles()]);
  return usuarios.filter(u => participaCompras(u, permisos?.[u.role] ?? defaultsFor(u.role), roles.find(r => r.key === u.role)?.solo_telefono === true))
    .map(usuario => ({ usuario, link: `#/app/pedidos?detalle=${encodeURIComponent(ordenId)}` }));
}
/** Consulta únicamente la orden del hilo, nunca el catálogo de otras órdenes. */
export async function cargarReferenciasDelivery(ordenId: string) {
  const { data, error } = await supabase.from('ordenes').select('codigo, oc_codigo, items, proveedor_id, almacen_destino').eq('id', ordenId).single();
  if (error || !data) throw new Error('No se pudieron verificar las referencias de esta orden. Reintenta.');
  let proveedor: { nombre?: string | null; direccion?: string | null } | null = null;
  if (data.proveedor_id) {
    const r = await supabase.from('proveedores').select('razon_social, direccion').eq('id', data.proveedor_id).maybeSingle();
    if (!r.error) proveedor = r.data ? { nombre: r.data.razon_social, direccion: r.data.direccion } : null;
  }
  return referenciasDelivery(data as Pick<Orden, 'codigo' | 'oc_codigo' | 'items' | 'proveedor_id' | 'almacen_destino'>, proveedor);
}
export async function verificarEmisorDelivery(): Promise<string> {
  const { data: sesion, error } = await supabase.auth.getUser();
  if (error || !sesion.user?.email) throw new Error('La sesión no está disponible. Vuelve a ingresar.');
  const u = await supabase.from('usuarios').select('role, estado, archivado_en, bloqueado').eq('id', sesion.user.id).single();
  if (u.error || !u.data || u.data.estado !== 'activo' || u.data.archivado_en || u.data.bloqueado) throw new Error('No tienes acceso activo para enviar desde Delivery.');
  const role = u.data.role;
  if (role !== 'admin') {
    const permisos = await loadRolePermisos(role) ?? defaultsFor(role);
    if (!(['delivery','carga_pesada'] as const).some(k => permisos[k]?.full || (permisos[k]?.lectura && permisos[k]?.escritura))) {
      throw new Error('No tienes permiso para enviar desde Delivery.');
    }
  }
  return sesion.user.email;
}