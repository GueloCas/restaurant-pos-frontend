// Reglas de los espacios de trabajo (docs/plan-rediseno-por-rol.md §3). Solo deciden qué muestra la interfaz:
// la autorización real está en Supabase.
import { hasPermission, type Permission, type Role } from './permissions';

export type Workspace = 'admin' | 'salon' | 'caja';

export const workspaceLabels: Record<Workspace, string> = { admin: 'Administración', salon: 'Salón', caja: 'Caja' };

// El primero de cada lista es el espacio por defecto.
const access: Record<Role, readonly [Workspace, ...Workspace[]]> = {
  ADMIN: ['admin', 'salon', 'caja'],
  CASHIER: ['caja', 'salon'],
  WAITER: ['salon'],
};

export function workspacesFor(role: Role): Workspace[] {
  return [...access[role]];
}

export function defaultWorkspace(role: Role): Workspace {
  return access[role][0];
}

export function canUseWorkspace(role: Role, workspace: string | null | undefined): workspace is Workspace {
  return (access[role] as readonly (string | null | undefined)[]).includes(workspace);
}

export function workspacePath(workspace: Workspace): string {
  return `/${workspace}`;
}

/** Ruta inicial: el último espacio usado si el rol todavía lo permite; si no, el espacio por defecto. */
export function resolveHome(role: Role, stored: string | null | undefined): string {
  return workspacePath(canUseWorkspace(role, stored) ? stored : defaultWorkspace(role));
}

export function workspaceStorageKey(userId: string): string {
  return `pos:workspace:${userId}`;
}

/** Etiqueta que recuerda al administrador que está trabajando en el espacio de otro rol. */
export function modeLabel(role: Role, workspace: Workspace): string | null {
  if (role !== 'ADMIN' || workspace === 'admin') return null;
  return workspace === 'salon' ? 'Modo mesero' : 'Modo caja';
}

export interface NavItem {
  label: string;
  path: string;
  permission: Permission;
  /** Activo solo en la ruta exacta (inicio del espacio). */
  end?: boolean;
  /** Otras rutas que también marcan este ítem como activo. */
  also?: string;
}

const navigation: Record<Workspace, readonly NavItem[]> = {
  admin: [
    { label: 'Resumen', path: '/admin', permission: 'manageRestaurant', end: true },
    { label: 'Salón', path: '/admin/salon', permission: 'manageTables' },
    { label: 'Carta', path: '/admin/carta', permission: 'manageCatalog' },
    { label: 'Equipo', path: '/admin/equipo', permission: 'manageStaff' },
    { label: 'Ventas', path: '/admin/ventas', permission: 'viewSalesHistory' },
    { label: 'Configuración', path: '/admin/configuracion', permission: 'manageRestaurant' },
  ],
  salon: [
    { label: 'Mis mesas', path: '/salon', permission: 'viewTables', end: true },
    { label: 'Salón', path: '/salon/mesas', permission: 'viewTables' },
    { label: 'Carta', path: '/salon/carta', permission: 'viewCatalog' },
  ],
  caja: [
    { label: 'Cobros', path: '/caja', permission: 'collectPayments', end: true, also: '/caja/cobro' },
    { label: 'Comandas', path: '/caja/comandas', permission: 'collectPayments' },
    { label: 'Turno', path: '/caja/turno', permission: 'collectPayments' },
    { label: 'Ventas', path: '/caja/ventas', permission: 'viewSalesHistory' },
    { label: 'Agotados', path: '/caja/disponibilidad', permission: 'changeAvailability' },
  ],
};

export function navFor(workspace: Workspace, role: Role): NavItem[] {
  if (!canUseWorkspace(role, workspace)) return [];
  return navigation[workspace].filter(item => hasPermission(role, item.permission));
}

/** Destino de una ruta anterior a los espacios de trabajo, o null si la ruta no es antigua. */
export function legacyPath(pathname: string, role: Role): string | null {
  const path = pathname.replace(/\/+$/, '').toLowerCase();
  const isAdmin = role === 'ADMIN';
  if (path === '/dashboard') return '/inicio';
  if (path === '/mesas') return '/salon/mesas';
  if (path.startsWith('/mesas/')) return `/salon${path}`;
  if (path === '/ventas') return isAdmin ? '/admin/ventas' : '/caja/ventas';
  if (path === '/catalogo') return isAdmin ? '/admin/carta' : '/salon/carta';
  if (path === '/catalogo/opciones') {
    // El cajero marca opciones agotadas, así que las encuentra en su propio espacio.
    const menu = isAdmin ? '/admin/carta' : role === 'CASHIER' ? '/caja/disponibilidad' : '/salon/carta';
    return `${menu}?tab=opciones`;
  }
  if (path === '/empleados') return '/admin/equipo';
  return null;
}
