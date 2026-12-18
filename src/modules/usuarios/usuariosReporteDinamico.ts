/* ============================================================
   MGG · Usuarios y Permisos · Reporte Dinámico
   Matriz de usuarios, roles, estado y permisos por módulo
   (Lectura, Escritura, Full) con exportación a PDF, Excel y CSV.
   ============================================================ */

import type { ConfigReporteDinamico, FilaDinamica } from '@/shared/lib/reporteDinamicoGenerico';
import { MODULES, loadPermisos } from './permisos.repository';
import { listRoles } from './roles.repository';
import { listUsuarios } from './usuarios.repository';

export const CONFIG_REPORTE_USUARIOS: ConfigReporteDinamico = {
  titulo: '📊 Reporte dinámico · Usuarios y Permisos',
  subtitulo: 'Matriz de cuentas, roles asignados y alcance por módulo',
  nombreArchivo: 'usuarios-permisos-dinamico',
  conRangoFechas: false,
  tituloGrupo: 'Rol',
  columnas: [
    { key: 'usuario', label: 'Usuario', defecto: true },
    { key: 'email', label: 'Correo', defecto: true },
    { key: 'documento', label: 'Cédula / Teléfono', defecto: false },
    { key: 'rol', label: 'Rol', defecto: true },
    { key: 'estado', label: 'Estado', defecto: true },
    { key: 'lectura', label: 'Lectura', defecto: true },
    { key: 'escritura', label: 'Escritura', defecto: true },
    { key: 'full', label: 'Control Full', defecto: true },
    { key: 'totalModulos', label: 'Módulos activos', defecto: true, align: 'right' },
  ],
  filtros: [
    { key: 'rol', label: 'Rol', placeholder: 'Todos los roles…' },
    { key: 'estado', label: 'Estado', placeholder: 'Todos los estados…' },
    { key: 'usuario', label: 'Usuario', placeholder: 'Todos los usuarios…' },
  ],
  cargarFilas: async (): Promise<FilaDinamica[]> => {
    const [usuarios, roles, allPermisos] = await Promise.all([
      listUsuarios().catch(() => []),
      listRoles().catch(() => []),
      loadPermisos().catch(() => null),
    ]);

    const rolLabel = new Map(roles.map((r) => [r.key, r.label || r.key]));

    return usuarios.map((u) => {
      const nombreCompleto = `${u.nombre ?? ''} ${u.apellido ?? ''}`.trim() || u.email;
      const rolKey = u.role;
      const rolTxt = rolLabel.get(rolKey) || rolKey || 'Sin rol';
      const estado = u.archivado_en ? 'archivado' : u.estado;
      const perms = allPermisos?.[rolKey];

      const lec: string[] = [];
      const esc: string[] = [];
      const full: string[] = [];

      if (u.role === 'admin' && !perms) {
        full.push('Todos los módulos (Admin)');
      } else if (perms) {
        for (const m of MODULES) {
          const p = perms[m.key];
          if (!p) continue;
          if (p.full) full.push(m.label);
          else if (p.escritura) esc.push(m.label);
          else if (p.lectura) lec.push(m.label);
        }
      }

      const totalActivos = u.role === 'admin' && !perms
        ? MODULES.length
        : lec.length + esc.length + full.length;

      return {
        id: u.id,
        grupo: rolTxt,
        valores: {
          usuario: nombreCompleto,
          email: u.email,
          documento: [u.ci, u.telefono].filter(Boolean).join(' · ') || '—',
          rol: rolTxt,
          estado,
          lectura: lec.join(', ') || '—',
          escritura: esc.join(', ') || '—',
          full: full.join(', ') || '—',
          totalModulos: String(totalActivos),
        },
        filtros: {
          rol: rolTxt,
          estado,
          usuario: nombreCompleto,
        },
        textoBusqueda: `${u.email} ${u.ci ?? ''} ${lec.join(' ')} ${esc.join(' ')} ${full.join(' ')}`,
      };
    });
  },
  resumirKpis: (filas) => {
    const activos = filas.filter((f) => f.filtros?.estado === 'activo').length;
    const roles = new Set(filas.map((f) => f.filtros?.rol).filter(Boolean)).size;
    return [
      { label: 'Usuarios', value: String(filas.length) },
      { label: 'Activos', value: String(activos) },
      { label: 'Roles', value: String(roles) },
    ];
  },
};
