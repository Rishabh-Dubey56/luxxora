'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ShoppingBag, Trash2 } from 'lucide-react';
import type { CartLine } from '@luxora/shared-types';
import { messageOf } from '@/lib/api';
import { plural, rupees } from '@/lib/format';
import { useCart, useRemoveLine, useSetQuantity } from '@/lib/queries';
import { useUi } from '@/lib/ui-store';
import { QuantityPicker } from '../product/buy-box';
import { EmptyState, ErrorState, Skeleton } from '../ui/bits';
import { Button, ButtonLink, off } from '../ui/button';
import { Sheet } from '../ui/dialog';

const ISSUES = { OUT_OF_STOCK: 'Sold out', NOT_ENOUGH_STOCK: 'Not enough stock', UNAVAILABLE: 'No longer available' } as const;

export function CartRow({ line, onNavigate }: { line: CartLine; onNavigate?: () => void }) {
  const set = useSetQuantity();
  const remove = useRemoveLine();
  const busy = set.isPending || remove.isPending;
  return (
    <li className="flex gap-4 py-5" aria-busy={busy}>
      <Link href={`/product/${line.slug}`} onClick={onNavigate} className="plinth relative size-24 shrink-0 overflow-hidden rounded-md border border-line bg-card sm:size-26" tabIndex={-1} aria-hidden>
        {line.image && <Image src={line.image} alt="" fill sizes="104px" className="object-contain p-2" />}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={`/product/${line.slug}`} onClick={onNavigate} className="line-clamp-2 leading-snug font-semibold hover:text-neon">{line.name}</Link>
            <p className="mt-0.5 text-sm text-muted">{line.variantLabel}</p>
          </div>
          <span className="nums shrink-0 font-semibold">{rupees(line.lineTotal)}</span>
        </div>
        {line.issue ? (
          <p className="mt-1 text-sm font-semibold text-bad">{ISSUES[line.issue]}{line.issue === 'NOT_ENOUGH_STOCK' && `, ${line.available} left`}</p>
        ) : (
          line.previousPrice && <p className="mt-1 text-sm text-warn">Price {Number(line.unitPrice) < Number(line.previousPrice) ? 'dropped' : 'rose'} from {rupees(line.previousPrice)}</p>
        )}
        <div className="mt-auto flex items-center justify-between pt-3">
          <QuantityPicker small label={`Quantity of ${line.name}`} value={line.quantity} max={Math.max(line.maxQuantity, 1)} busy={busy} disabled={line.issue === 'UNAVAILABLE' || line.issue === 'OUT_OF_STOCK'} onChange={(quantity) => set.mutate({ id: line.id, quantity })} />
          <button type="button" aria-label={`Remove ${line.name}`} title="Remove" onClick={() => remove.mutate(line.id)} {...off(busy)} className="grid size-10 place-items-center rounded-full text-muted transition-colors hover:bg-bad/12 hover:text-bad off:opacity-40"><Trash2 className="size-4.5" aria-hidden /></button>
        </div>
      </div>
    </li>
  );
}

/** How far the cart is from free delivery, as a line of light. */
export function FreeShippingBar({ subtotal, gap }: { subtotal: number; gap: string | null }) {
  const pct = gap ? Math.min(100, (subtotal / (subtotal + Number(gap))) * 100) : 100;
  return (
    <div>
      <p className="text-sm">{gap ? <>Add <span className="nums font-semibold text-neon">{rupees(gap)}</span> more for free delivery</> : 'Your order ships free'}</p>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-primary shadow-[0_0_12px_rgb(192_132_252)] transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

export function CartDrawer() {
  const open = useUi((s) => s.cartOpen);
  const show = useUi((s) => s.show);
  const { data: cart, error, refetch } = useCart();
  const close = () => show(null);
  const net = cart ? Number(cart.subtotal) - Number(cart.discount) : 0;
  return (
    <Sheet
      open={open}
      onClose={close}
      title={cart?.itemCount ? `Cart (${cart.itemCount})` : 'Cart'}
      footer={
        cart && cart.lines.length > 0 && (
          <div className="space-y-4">
            <FreeShippingBar subtotal={net} gap={cart.freeShippingGap} />
            <div className="flex items-baseline justify-between"><span className="text-muted">Subtotal</span><span className="nums text-xl font-semibold">{rupees(net)}</span></div>
            <div className="grid grid-cols-2 gap-3">
              <ButtonLink href="/cart" variant="outline" onClick={close}>View cart</ButtonLink>
              <ButtonLink href={cart.hasIssues ? '/cart' : '/checkout'} onClick={close}>Checkout</ButtonLink>
            </div>
          </div>
        )
      }
    >
      {error ? (
        <ErrorState message={messageOf(error)} retry={<Button onClick={() => void refetch()}>Try again</Button>} />
      ) : !cart ? (
        <div className="space-y-5 px-6 py-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : cart.lines.length === 0 ? (
        <EmptyState icon={ShoppingBag} title="Your cart is empty" action={<ButtonLink href="/shop" onClick={close}>Start shopping</ButtonLink>}>Everything you add shows up here, on every device you sign in on.</EmptyState>
      ) : (
        <ul className="divide-y divide-line px-6" aria-label={plural(cart.itemCount, 'item')}>{cart.lines.map((l) => <CartRow key={l.id} line={l} onNavigate={close} />)}</ul>
      )}
    </Sheet>
  );
}
