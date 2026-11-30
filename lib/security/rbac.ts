import { AdminUser } from '@/types';

export type AdminRole = 'superadmin' | 'admin' | 'manager';

export type AdminPermission =
  | 'view_dashboard'
  | 'manage_products'      // create, edit, delete products
  | 'view_products'        // read-only
  | 'manage_categories'    // edit categories
  | 'manage_orders'        // update status, add tracking
  | 'delete_orders'        // permanently delete orders
  | 'view_customers'       // view customer directory & export
  | 'manage_customers'     // individual customer GDPR/DPDP deletion
  | 'manage_coupons'       // create, edit, delete coupons
  | 'view_coupons'         // read-only
  | 'manage_settings'      // site settings, offer banner, frame stock
  | 'manage_team'          // add/remove team accounts
  | 'system_reset';        // destructive database reset

const ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  superadmin: [
    'view_dashboard',
    'manage_products',
    'view_products',
    'manage_categories',
    'manage_orders',
    'delete_orders',
    'view_customers',
    'manage_customers',
    'manage_coupons',
    'view_coupons',
    'manage_settings',
    'manage_team',
    'system_reset',
  ],
  admin: [
    'view_dashboard',
    'manage_products',
    'view_products',
    'manage_categories',
    'manage_orders',
    'delete_orders',
    'view_customers',
    'manage_customers',
    'manage_coupons',
    'view_coupons',
    'manage_settings',
  ],
  manager: [
    'view_dashboard',
    'view_products',
    'manage_orders', // Can update status and tracking for order fulfillment
    'view_customers',
    'view_coupons',
  ],
};

/**
 * Checks if a user has a specific permission.
 */
export function hasPermission(user: AdminUser | null | undefined, permission: AdminPermission): boolean {
  if (!user || !user.role) return false;
  const role = user.role as AdminRole;
  const permissions = ROLE_PERMISSIONS[role];
  if (!permissions) return false;
  return permissions.includes(permission);
}

/**
 * Checks if a user matches one of the allowed roles.
 */
export function hasAllowedRole(user: AdminUser | null | undefined, allowedRoles: AdminRole[]): boolean {
  if (!user || !user.role) return false;
  return allowedRoles.includes(user.role as AdminRole);
}

/**
 * Enforces role check and returns an error response if not authorized.
 */
export function checkPermission(
  user: AdminUser | null | undefined,
  permission: AdminPermission
): { authorized: boolean; error?: string; status?: number } {
  if (!user) {
    return { authorized: false, error: 'Unauthorized: Admin session required.', status: 401 };
  }
  if (!hasPermission(user, permission)) {
    return {
      authorized: false,
      error: `Access Denied: Insufficient permissions for role "${user.role}".`,
      status: 403,
    };
  }
  return { authorized: true };
}
