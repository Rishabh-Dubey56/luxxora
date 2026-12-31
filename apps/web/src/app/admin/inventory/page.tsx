import type { Metadata } from 'next';
import { InventoryAdmin } from '@/components/admin/inventory';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Inventory' };

export default async function Page() {
  if (!(await requireStaff('inventory:read'))) return null;
  return <InventoryAdmin />;
}
