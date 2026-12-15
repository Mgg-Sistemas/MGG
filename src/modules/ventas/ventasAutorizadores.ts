/* ============================================================
   MGG · (traído de Golden Touch 11-11-2026) · Ventas · Quién AUTORIZA las ventas

   Toda venta (nota de entrega o factura, venta o permuta) pasa por una
   autorización previa antes de mover dinero. La dan dos personas:
     · JESUS LOZADA  (admin / Gerente)
     · LEYDIS RENGEL (Jefa de administración)

   Son las mismas que aprueban las Órdenes de Compra, así que se toman sus
   correos de `aprobadoresOc.ts` en vez de repetirlos.

   OJO: esto SOLO decide qué botones se ven. Quien de verdad lo hace cumplir
   es la base (`es_autorizador_ventas()` en
   supabase/2026-09-18-ventas-documento-igtf-autorizacion.sql), con los mismos
   dos correos. Si cambia una persona, se cambia en los dos lados.
   ============================================================ */
import { autorizadoPara, type UsuarioAutorizado } from '@/modules/usuarios/autorizados';

export const AUTORIZADORES_VENTAS_TEXTO = 'los autorizados para aprobar despachos';

/** ¿Este usuario puede aprobar despachos (y autorizar/rechazar permutas)?
 *  Solo los usuarios que figuran en «Usuarios autorizados › Aprobar despachos de ventas». */
export function puedeAutorizarVentas(
  email?: string | null, _esAdmin = false, lista?: UsuarioAutorizado[] | null,
): boolean {
  return autorizadoPara(email, 'despachos', lista ?? undefined) === true;
}
