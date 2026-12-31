'use client';

import { Heart } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useToggleWish, useWishlist } from '@/lib/queries';
import { off } from '../ui/button';

export function WishButton({ productId, name, className, withLabel }: { productId: string; name: string; className?: string; withLabel?: boolean }) {
  const saved = !!useWishlist().data?.productIds.includes(productId);
  const toggle = useToggleWish();
  const label = saved ? `Remove ${name} from wishlist` : `Save ${name} to wishlist`;
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={label}
      title={saved ? 'Remove from wishlist' : 'Save to wishlist'}
      onClick={() => toggle.mutate({ id: productId, saved })}
      {...off(toggle.isPending)}
      className={cn('group/heart inline-flex items-center justify-center gap-2 rounded-full transition-colors', !withLabel && 'size-10', className)}
    >
      <Heart className={cn('size-5 transition-transform duration-300 ease-spring group-active/heart:scale-75', saved ? 'scale-110 text-neon' : 'text-fg/80 group-hover/heart:text-neon')} fill={saved ? 'currentColor' : 'none'} aria-hidden />
      {withLabel && <span aria-hidden>{saved ? 'Saved' : 'Save'}</span>}
    </button>
  );
}
