import type { OrderDetail } from '@luxora/shared-types';

type Address = OrderDetail['shippingAddress'];

export function AddressLines({ address: a, className }: { address: Address; className?: string }) {
  return (
    <address className={`not-italic leading-relaxed text-fg/80 ${className ?? ''}`}>
      <span className="font-semibold text-fg">{a.fullName}</span><br />
      {a.line1}<br />
      {a.line2 && <>{a.line2}<br /></>}
      {a.landmark && <>{a.landmark}<br /></>}
      {a.city}, {a.state} <span className="nums">{a.postalCode}</span><br />
      <span className="nums">{a.phone}</span>
    </address>
  );
}
