import { Boxes, ClipboardList, FolderTree, History, House, LayoutDashboard, LifeBuoy, Mail, MessageSquareText, Package, RotateCcw, Tag, TicketPercent, Truck, UserCog, Users, type LucideIcon } from 'lucide-react';
import type { PermissionKey } from '@luxora/shared-types';

interface AdminLink {
  label: string;
  href: string;
  icon: LucideIcon;
  needs: PermissionKey;
}

/** What each role finds in the side menu. The API checks the same permission on every request. */
const ADMIN_NAV: { group: string; items: AdminLink[] }[] = [
  { group: '', items: [{ label: 'Dashboard', href: '/admin', icon: LayoutDashboard, needs: 'dashboard:read' }] },
  {
    group: 'Sales',
    items: [
      { label: 'Orders', href: '/admin/orders', icon: Package, needs: 'orders:read' },
      { label: 'Returns', href: '/admin/returns', icon: RotateCcw, needs: 'orders:read' },
      { label: 'Customers', href: '/admin/customers', icon: Users, needs: 'customers:read' },
      { label: 'Support', href: '/admin/support', icon: LifeBuoy, needs: 'support:write' },
      { label: 'Reviews', href: '/admin/reviews', icon: MessageSquareText, needs: 'reviews:write' },
    ],
  },
  {
    group: 'Catalogue',
    items: [
      { label: 'Products', href: '/admin/products', icon: Tag, needs: 'products:read' },
      { label: 'Inventory', href: '/admin/inventory', icon: Boxes, needs: 'inventory:read' },
      { label: 'Categories', href: '/admin/categories', icon: FolderTree, needs: 'categories:write' },
      { label: 'Brands', href: '/admin/brands', icon: ClipboardList, needs: 'products:write' },
    ],
  },
  {
    group: 'Storefront',
    items: [
      { label: 'Homepage', href: '/admin/content', icon: House, needs: 'content:write' },
      { label: 'Coupons', href: '/admin/coupons', icon: TicketPercent, needs: 'coupons:write' },
      { label: 'Delivery', href: '/admin/delivery', icon: Truck, needs: 'content:write' },
      { label: 'Subscribers', href: '/admin/subscribers', icon: Mail, needs: 'content:write' },
    ],
  },
  {
    group: 'Team',
    items: [
      { label: 'Staff', href: '/admin/staff', icon: UserCog, needs: 'staff:write' },
      { label: 'Activity', href: '/admin/activity', icon: History, needs: 'audit:read' },
    ],
  },
];

export const allowedLinks = (permissions: readonly PermissionKey[]) => ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => permissions.includes(i.needs)) })).filter((g) => g.items.length);
