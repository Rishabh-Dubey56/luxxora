'use client';

import { ArrowLeft, Lock, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { messageOf } from '@/lib/api';
import { rupees } from '@/lib/format';
import { useCart } from '@/lib/queries';
import { EmptyState, ErrorState, Skeleton } from '../ui/bits';
import { Button, ButtonLink } from '../ui/button';
import { CartRow, FreeShippingBar } from './cart-drawer';
import { CouponField } from './coupon';
import { Totals } from './totals';

export function CartView() {
  const { data: cart, error, refetch } = useCart();
  if (error && !cart) return <ErrorState message={messageOf(error)} retry={<Button onClick={() => void refetch()}>Try again</Button>} />;
  if (!cart)
    return <div className="grid gap-10 lg:grid-cols-[1fr_24rem]"><div className="space-y-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-96" /></div>;
  if (!cart.lines.length)
    return <EmptyState icon={ShoppingBag} title="Your cart is empty" action={<><ButtonLink href="/shop">Start shopping</ButtonLink><ButtonLink href="/wishlist" variant="outline">Open wishlist</ButtonLink></>}>Things you add will wait here, on this device and in your account.</EmptyState>;
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[1fr_24rem] lg:gap-14">
      <div>
        <ul className="divide-y divide-line border-y border-line">{cart.lines.map((l) => <CartRow key={l.id} line={l} />)}</ul>
        <Link href="/shop" className="mt-6 inline-flex items-center gap-2 font-semibold text-neon hover:underline"><ArrowLeft className="size-4" aria-hidden />Continue shopping</Link>
      </div>
      <section aria-labelledby="summary" className="stays rounded-xl border border-line bg-surface p-6">
        <h2 id="summary" className="mb-5 text-xl tracking-tight">Summary</h2>
        <div className="space-y-6">
          <FreeShippingBar subtotal={Number(cart.subtotal) - Number(cart.discount)} gap={cart.freeShippingGap} />
          <CouponField cart={cart} />
          <Totals subtotal={cart.subtotal} discount={cart.discount} coupon={cart.coupon?.code} shipping={cart.shipping} total={cart.total} taxIncluded={cart.taxIncluded} />
          {Number(cart.savings) > 0 && <p className="nums rounded-md bg-good/10 px-4 py-2.5 text-sm text-good">You save {rupees(cart.savings)} on this order</p>}
          {cart.hasIssues && <p role="alert" className="text-sm text-bad">Something in your cart cannot be bought right now. Change or remove it to continue.</p>}
          {cart.hasIssues ? <Button size="lg" className="w-full" disabled>Checkout</Button> : <ButtonLink href="/checkout" size="lg" className="w-full"><Lock className="size-4" aria-hidden />Checkout</ButtonLink>}
        </div>
      </section>
    </div>
  );
}
