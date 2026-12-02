import type { ModuleKey } from '@/modules/usuarios/permisos.repository';

export type CategoriaPushRol = ModuleKey | 'general';

export interface ConfigPushRol {
  habilitado: boolean;
  modulos: Partial<Record<CategoriaPushRol, boolean>>;
}

export function normalizarPushRol(raw: unknown): ConfigPushRol {
  const config = raw && typeof raw === 'object' ? raw as Partial<ConfigPushRol> : {};
  const flags = config.modulos && typeof config.modulos === 'object' && !Array.isArray(config.modulos) ? config.modulos : {};
  return { habilitado: config.habilitado !== false, modulos: Object.fromEntries(Object.entries(flags).filter(([, v]) => typeof v === 'boolean')) };
}

let configuracion: ConfigPushRol | null = null;
let puedeLeer: (modulo: ModuleKey) => boolean = () => false;

export function configurarPushSesion(config: ConfigPushRol | null, can?: (modulo: ModuleKey) => boolean): void {
  configuracion = config;
  puedeLeer = can ?? (() => false);
}

export function rolPermitePush(modulos: readonly ModuleKey[] = []): boolean {
  if (!configuracion?.habilitado) return false;
  const { modulos: preferencias } = configuracion;
  if (!modulos.length) return preferencias.general !== false;
  return modulos.some((modulo) => preferencias[modulo] !== false && puedeLeer(modulo));
}
