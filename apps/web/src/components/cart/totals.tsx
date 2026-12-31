import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { rupees } from '@/lib/format';

const Row = ({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) => <div className={cn('flex items-baseline justify-between gap-4', className)}><dt className="text-muted">{label}</dt><dd className="nums font-medium">{children}</dd></div>;

/** The sum as the server worked it out. Used for the cart, checkout and every order. */
export function Totals({ subtotal, discount, coupon, shipping, shippingLabel = 'Delivery', total, taxIncluded, refunded, totalLabel = 'Total' }: { subtotal: string; discount: string; coupon?: string | null; shipping: string; shippingLabel?: ReactNode; total: string; taxIncluded: string; refunded?: string; totalLabel?: string }) {
  return (
    <dl className="space-y-3">
      <Row label="Subtotal">{rupees(subtotal)}</Row>
      {Number(discount) > 0 && <Row label={coupon ? `Coupon ${coupon}` : 'Discount'}><span className="text-good">−{rupees(discount)}</span></Row>}
      <Row label={shippingLabel}>{Number(shipping) > 0 ? rupees(shipping) : <span className="text-good">Free</span>}</Row>
      <div className="flex items-baseline justify-between gap-4 border-t border-line pt-4">
        <dt className="text-lg font-semibold">{totalLabel}</dt>
        <dd className="nums text-right"><span className="text-2xl font-semibold">{rupees(total)}</span><span className="mt-0.5 block text-sm text-muted">Includes {rupees(taxIncluded)} GST</span></dd>
      </div>
      {Number(refunded) > 0 && <Row label="Refunded">−{rupees(refunded!)}</Row>}
    </dl>
  );
}
