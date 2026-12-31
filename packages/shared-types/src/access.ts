export const ROLES = [
  'CUSTOMER',
  'ADMIN',
  'SUPER_ADMIN',
  'PRODUCT_MANAGER',
  'ORDER_MANAGER',
  'INVENTORY_MANAGER',
  'SUPPORT_MANAGER',
] as const;
export type RoleKey = (typeof ROLES)[number];

export const PERMISSIONS = {
  'dashboard:read': 'See the dashboard and analytics',
  'products:read': 'See products including drafts',
  'products:write': 'Create, edit and archive products, brands and media',
  'categories:write': 'Create and edit categories',
  'inventory:read': 'See stock levels and movements',
  'inventory:write': 'Adjust stock',
  'orders:read': 'See all orders',
  'orders:write': 'Move orders through fulfilment and handle returns',
  'orders:refund': 'Issue refunds',
  'customers:read': 'See customer accounts',
  'customers:write': 'Suspend and restore customer accounts',
  'coupons:write': 'Create and edit coupons',
  'content:write': 'Edit banners, homepage sections, shipping methods and subscribers',
  'reviews:write': 'Moderate reviews',
  'support:write': 'Read and answer support requests',
  'audit:read': 'Read the audit log',
  'staff:write': 'Assign staff roles',
} as const;
export type PermissionKey = keyof typeof PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

/** Seeded role definitions. The database copy is authoritative at runtime. */
export const ROLE_DEFINITIONS: Record<RoleKey, { name: string; description: string; permissions: PermissionKey[] }> = {
  CUSTOMER: { name: 'Customer', description: 'Shops and manages their own account', permissions: [] },
  SUPER_ADMIN: { name: 'Super Admin', description: 'Everything, including staff roles', permissions: PERMISSION_KEYS },
  ADMIN: {
    name: 'Admin',
    description: 'Runs the store day to day, without staff role changes',
    permissions: PERMISSION_KEYS.filter((p) => p !== 'staff:write'),
  },
  PRODUCT_MANAGER: {
    name: 'Product Manager',
    description: 'Catalogue, reviews and homepage content',
    permissions: ['dashboard:read', 'products:read', 'products:write', 'categories:write', 'inventory:read', 'content:write', 'reviews:write'],
  },
  ORDER_MANAGER: {
    name: 'Order Manager',
    description: 'Orders, returns and refunds',
    permissions: ['dashboard:read', 'orders:read', 'orders:write', 'orders:refund', 'customers:read', 'inventory:read', 'products:read'],
  },
  INVENTORY_MANAGER: {
    name: 'Inventory Manager',
    description: 'Stock levels and movements',
    permissions: ['products:read', 'inventory:read', 'inventory:write'],
  },
  SUPPORT_MANAGER: {
    name: 'Support Manager',
    description: 'Support requests, reviews and customer lookups',
    permissions: ['orders:read', 'customers:read', 'reviews:write', 'support:write'],
  },
};
