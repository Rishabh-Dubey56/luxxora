'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Package, RotateCcw } from 'lucide-react';
import { ORDER_STATUS_LABELS, ORDER_STATUSES, type AdminOrderRow, type AdminReturnRow } from '@luxora/shared-types';
import { formatDate, formatDateTime, plural, rupees } from '@/lib/format';
import { RETURN_LABEL, RETURN_TONE } from '../orders/order-view';
import { Badge, OrderBadge, PaymentBadge } from '../ui/bits';
import { toast } from '../ui/toast';
import { adminKey, AdminHead, AdminList, RowLink } from './kit';
import { ReturnActions } from './return-actions';
import { useCan } from './shell';

const badges = (o: AdminOrderRow) => <span className="flex flex-wrap gap-1.5"><OrderBadge status={o.status} />{o.wantsToCancel && <Badge tone="warn">Wants to cancel</Badge>}{o.hasOpenReturn && o.status !== 'RETURN_REQUESTED' && <Badge tone="warn">Return</Badge>}</span>;

export function OrdersAdmin() {
  return (
    <>
      <AdminHead title="Orders" />
      <AdminList<AdminOrderRow>
        path="/admin/orders"
        label="Orders"
        search="Search number, name, email or phone"
        filters={[
          { name: 'status', label: 'Any status', options: [...ORDER_STATUSES.map((s) => [s, ORDER_STATUS_LABELS[s]] as const), ['CANCEL_REQUESTED', 'Wants to cancel']] },
          { name: 'paymentMethod', label: 'Any payment', options: [['RAZORPAY', 'Paid online'], ['COD', 'Cash on delivery']] },
        ]}
        empty={{ icon: Package, title: 'No orders yet', text: 'Orders appear here as soon as someone checks out.' }}
        columns={[
          { head: 'Order', cell: (o) => <><RowLink href={`/admin/orders/${o.id}`} className="nums whitespace-nowrap">{o.number}</RowLink><span className="nums block text-sm text-muted"><span className="sm:hidden">{formatDate(o.createdAt)}</span><span className="hidden sm:inline">{formatDateTime(o.createdAt)}</span></span><span className="mt-2 block sm:hidden">{badges(o)}</span></> },
          { head: 'Customer', cell: (o) => <><span className="block">{o.customer.name}</span><span className="block max-w-56 truncate text-sm text-muted">{o.customer.email}</span></>, className: 'hidden md:table-cell' },
          { head: 'Items', cell: (o) => <span className="line-clamp-1 max-w-64">{o.firstItemName}{o.itemCount > 1 && <span className="text-muted"> +{o.itemCount - 1}</span>}</span>, className: 'hidden xl:table-cell' },
          { head: 'Status', cell: badges, className: 'hidden sm:table-cell' },
          { head: 'Payment', cell: (o) => <PaymentBadge status={o.paymentStatus} />, className: 'hidden lg:table-cell' },
          { head: 'Total', cell: (o) => rupees(o.total), num: true },
        ]}
      />
    </>
  );
}

export function ReturnsAdmin() {
  const can = useCan();
  const client = useQueryClient();
  return (
    <>
      <AdminHead title="Returns and exchanges" />
      <AdminList<AdminReturnRow>
        path="/admin/returns"
        label="Returns and exchanges"
        filters={[{ name: 'status', label: 'Any step', options: Object.entries(RETURN_LABEL) }]}
        empty={{ icon: RotateCcw, title: 'No requests', text: 'Customers can ask for a return or an exchange for seven days after delivery.' }}
        columns={[
          { head: 'Order', cell: (r) => <><RowLink href={`/admin/orders/${r.orderId}`} className="nums whitespace-nowrap">{r.orderNumber}</RowLink><span className="block text-sm text-muted">{r.customer}</span></> },
          { head: 'Request', cell: (r) => <><span className="block">{r.type === 'RETURN' ? 'Return' : 'Exchange'}: {r.reason}</span><span className="block text-sm text-muted">{plural(r.items.reduce((s, i) => s + i.quantity, 0), 'item')}: {r.items.map((i) => i.name).join(', ')}</span></>, className: 'hidden md:table-cell' },
          { head: 'Asked on', cell: (r) => <span className="nums whitespace-nowrap text-muted">{formatDate(r.createdAt)}</span>, className: 'hidden lg:table-cell' },
          { head: 'Step', cell: (r) => <Badge tone={RETURN_TONE[r.status]}>{RETURN_LABEL[r.status]}</Badge> },
          { head: <span className="sr-only">Actions</span>, cell: (r) => can('orders:write') && <ReturnActions request={r} onDone={() => { toast.ok('Saved'); void client.invalidateQueries({ queryKey: adminKey('/admin/returns') }); }} />, className: 'hidden sm:table-cell' },
        ]}
      />
    </>
  );
}
