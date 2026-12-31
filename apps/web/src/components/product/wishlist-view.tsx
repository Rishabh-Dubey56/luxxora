'use client';

import { Heart, LogIn } from 'lucide-react';
import Link from 'next/link';
import type { WishlistDto } from '@luxora/shared-types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, messageOf } from '@/lib/api';
import { plural } from '@/lib/format';
import { keys, useMe, useWishlist } from '@/lib/queries';
import { useUi } from '@/lib/ui-store';
import { EmptyState, ErrorState } from '../ui/bits';
import { Button, ButtonLink } from '../ui/button';
import { toast } from '../ui/toast';
import { gridClass, ProductCard, ProductCardSkeleton } from './product-card';

/** Adds the product to the cart first and only then takes it off the list, so nothing can get lost between. */
function MoveToCart({ item: p }: { item: WishlistDto['items'][number] }) {
  const client = useQueryClient();
  const move = useMutation({
    mutationFn: async () => {
      client.setQueryData(keys.cart, await api('/cart/items', { method: 'POST', body: { variantId: p.defaultVariantId, quantity: 1 } }));
      client.setQueryData(keys.wishlist, await api<WishlistDto>(`/wishlist/${p.id}`, { method: 'DELETE' }));
    },
    onSuccess: () => toast.ok(`${p.name} moved to your cart`, { label: 'View cart', run: () => useUi.getState().show('cart') }),
    onError: (err) => toast.error(err),
  });
  if (!p.inStock) return <p className="mt-3 rounded-full border border-line py-2.5 text-center text-sm font-semibold text-muted">Out of stock</p>;
  return p.defaultVariantId ? (
    <Button variant="outline" className="mt-3 w-full" loading={move.isPending} onClick={() => move.mutate()}>Move to cart</Button>
  ) : (
    <Button variant="outline" className="mt-3 w-full" onClick={() => useUi.getState().view(p.slug)}>Choose options</Button>
  );
}

export function WishlistView() {
  const { data, error, refetch } = useWishlist();
  const { user, isLoading } = useMe();
  if (error && !data) return <ErrorState message={messageOf(error)} retry={<Button onClick={() => void refetch()}>Try again</Button>} />;
  if (!data) return <div className={gridClass}>{[0, 1, 2, 3].map((i) => <ProductCardSkeleton key={i} />)}</div>;
  if (!data.items.length)
    return <EmptyState icon={Heart} title="Nothing saved yet" action={<ButtonLink href="/shop">Find something to love</ButtonLink>}>Tap the heart on any product and it will be kept here.</EmptyState>;
  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <p role="status" className="nums text-muted">{plural(data.items.length, 'item')}</p>
        {!user && !isLoading && <p className="flex items-center gap-2.5 text-sm text-muted"><LogIn className="size-4 text-neon" aria-hidden /><span><Link href="/login?next=/wishlist" className="font-semibold text-neon hover:underline">Sign in</Link> to see this list on every device.</span></p>}
      </div>
      <ul className={gridClass}>
        {data.items.map((p) => <li key={p.id} className="flex min-w-0 flex-col"><ProductCard product={p} className="flex-1" /><MoveToCart item={p} /></li>)}
      </ul>
    </>
  );
}
