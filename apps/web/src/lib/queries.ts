'use client';

import { createContext, useContext, useSyncExternalStore } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import type { CartDto, Me, NotificationDto, Page, WishlistDto } from '@luxora/shared-types';
import { toast } from '@/components/ui/toast';
import { api, ApiFailure } from './api';
import { useUi } from './ui-store';

/** Told by the server whether this browser holds a session, so guests never trigger a pointless 401. */
export const SessionHint = createContext(false);

export const keys = {
  me: ['me'] as const,
  cart: ['cart'] as const,
  wishlist: ['wishlist'] as const,
  notifications: ['notifications'] as const,
};

/**
 * Parts of a page can hydrate after the first answers are in. They have to start from what the server
 * drew, and the server draws nothing personal, so cached answers wait until that is done.
 */
const never = () => () => {};
function useAfterHydration<Q extends { data: unknown }>(query: Q): Q {
  const hydrated = useSyncExternalStore(never, () => true, () => false);
  return hydrated ? query : { ...query, data: undefined };
}

export function useMe() {
  const hint = useContext(SessionHint);
  const query = useAfterHydration(useQuery({
    queryKey: keys.me,
    enabled: hint,
    staleTime: 60_000,
    queryFn: async () => {
      try {
        return await api<Me>('/auth/me');
      } catch (err) {
        if (err instanceof ApiFailure && err.status === 401) return null;
        throw err;
      }
    },
  }));
  return { ...query, user: query.data ?? null };
}

export const useCart = () => useAfterHydration(useQuery({ queryKey: keys.cart, queryFn: () => api<CartDto>('/cart'), staleTime: 15_000 }));
export const useWishlist = () => useAfterHydration(useQuery({ queryKey: keys.wishlist, queryFn: () => api<WishlistDto>('/wishlist'), staleTime: 60_000 }));
export const useNotifications = (enabled = true) =>
  useAfterHydration(useQuery({ queryKey: keys.notifications, enabled, queryFn: () => api<Page<NotificationDto> & { unread: number }>('/notifications'), staleTime: 60_000 }));

/** A change that says how it went and reloads whatever it touched. */
export function useChange<V = void, T = unknown>(call: (v: V) => Promise<T>, { done, refresh = [], onDone }: { done?: string | ((result: T, v: V) => string); refresh?: QueryKey[]; onDone?: (result: T, v: V) => void } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: async (result, v) => {
      if (done) toast.ok(typeof done === 'string' ? done : done(result, v));
      onDone?.(result, v);
      await Promise.all(refresh.map((queryKey) => client.invalidateQueries({ queryKey })));
    },
    onError: (err) => toast.error(err),
  });
}

/** Every cart call answers with the whole cart, so the screen always shows the server's own totals. */
function useCartCall<V>(call: (v: V) => Promise<CartDto>, onDone?: (cart: CartDto, v: V) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: (cart, v) => {
      client.setQueryData(keys.cart, cart);
      onDone?.(cart, v);
    },
    onError: (err) => {
      toast.error(err);
      void client.invalidateQueries({ queryKey: keys.cart });
    },
  });
}

export const useAddToCart = (opts: { quiet?: boolean } = {}) =>
  useCartCall(
    (v: { variantId: string; quantity?: number }) => api<CartDto>('/cart/items', { method: 'POST', body: v }),
    () => void (opts.quiet || useUi.getState().show('cart')),
  );
export const useSetQuantity = () => useCartCall((v: { id: string; quantity: number }) => api<CartDto>(`/cart/items/${v.id}`, { method: 'PATCH', body: { quantity: v.quantity } }));
export const useRemoveLine = () => useCartCall((id: string) => api<CartDto>(`/cart/items/${id}`, { method: 'DELETE' }));
export const useRemoveCoupon = () => useCartCall((_: void) => api<CartDto>('/cart/coupon', { method: 'DELETE' }));

/** The coupon field shows its own errors, so this one stays silent. */
export function useApplyCoupon() {
  const client = useQueryClient();
  return useMutation({ mutationFn: (code: string) => api<CartDto>('/cart/coupon', { method: 'POST', body: { code } }), onSuccess: (cart) => client.setQueryData(keys.cart, cart) });
}

/** The heart fills at once and flips back if the server says no. */
export function useToggleWish() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, saved }: { id: string; saved: boolean }) =>
      saved ? api<WishlistDto>(`/wishlist/${id}`, { method: 'DELETE' }) : api<WishlistDto>('/wishlist', { method: 'POST', body: { productId: id } }),
    onMutate: async ({ id, saved }) => {
      await client.cancelQueries({ queryKey: keys.wishlist });
      const before = client.getQueryData<WishlistDto>(keys.wishlist);
      const ids = before?.productIds ?? [];
      client.setQueryData<WishlistDto>(keys.wishlist, { items: before?.items ?? [], productIds: saved ? ids.filter((x) => x !== id) : [...ids, id] });
      return { before };
    },
    onSuccess: (list, { saved }) => {
      client.setQueryData(keys.wishlist, list);
      toast.ok(saved ? 'Removed from your wishlist' : 'Saved to your wishlist');
    },
    onError: (err, _v, ctx) => {
      client.setQueryData(keys.wishlist, ctx?.before);
      toast.error(err);
    },
  });
}
