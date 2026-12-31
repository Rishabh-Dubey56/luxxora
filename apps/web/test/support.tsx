import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import type { CartDto, CartLine, Me, ProductCard } from '@luxora/shared-types';
import { Toaster } from '@/components/ui/toast';
import { SessionHint } from '@/lib/queries';

interface Reply {
  status: number;
  body: unknown;
}
const isReply = (x: unknown): x is Reply => !!x && typeof x === 'object' && 'status' in x && 'body' in x;
type Route = (body: any) => unknown;
const routes = new Map<string, Route>();
/** Every request the page sent, oldest first. */
export const requests: { route: string; body: any; csrf: string | null }[] = [];

/** Answers with an error, in the shape that the real API uses. */
export const refuse = (status: number, code: string, message: string, fields?: Record<string, string>): Reply => ({ status, body: { statusCode: status, code, message, fields, requestId: 'test' } });

/** Stands in for the API: on('POST /auth/login', (body) => answer). An unknown route fails the test. */
export const on = (route: string, answer: Route) => void routes.set(route, answer);
export const sent = (route: string) => requests.filter((r) => r.route === route);

export function resetServer() {
  routes.clear();
  requests.length = 0;
  on('GET /auth/csrf', () => ({ token: 'signed-token' }));
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const route = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    requests.push({ route, body, csrf: new Headers(init.headers).get('x-csrf-token') });
    const answer = routes.get(route);
    if (!answer) throw new Error(`The test has no answer for ${route}`);
    const result = await answer(body);
    const { status, body: json } = isReply(result) ? result : { status: 200, body: result };
    return new Response(JSON.stringify(json ?? null), { status, headers: { 'content-type': 'application/json' } });
  });
}

/** Renders with everything a page has around it. `signedIn` is what the server found in the cookies. */
export function show(ui: ReactElement, { signedIn = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    user: userEvent.setup(),
    ...render(
      <SessionHint value={signedIn}>
        <QueryClientProvider client={client}>
          {ui}
          <Toaster />
        </QueryClientProvider>
      </SessionHint>,
    ),
  };
}

export const me = (over: Partial<Me> = {}): Me => ({
  id: 'u1', email: 'riya@example.com', name: 'Riya Sen', phone: null, emailVerified: true, hasPassword: true, googleLinked: false, mfaEnabled: false, roles: ['CUSTOMER'], permissions: [],
  preferences: { emailOrderUpdates: true, emailMarketing: false, inAppUpdates: true, preferredPayment: null }, createdAt: '2026-01-01T00:00:00.000Z', ...over,
});

export const line = (over: Partial<CartLine> = {}): CartLine => ({
  id: 'l1', variantId: 'v1', productId: 'p1', slug: 'auralis-aura-one', name: 'Aura One Wireless Headphones', brand: 'Auralis', variantLabel: 'Obsidian', image: '/products/a.webp',
  quantity: 1, available: 3, maxQuantity: 3, unitPrice: '24999.00', compareAtPrice: null, lineTotal: '24999.00', issue: null, previousPrice: null, ...over,
});

export const cart = (over: Partial<CartDto> = {}): CartDto => {
  const lines = over.lines ?? [line()];
  const subtotal = lines.reduce((sum, l) => sum + Number(l.lineTotal), 0).toFixed(2);
  return { id: 'c1', lines, itemCount: lines.reduce((n, l) => n + l.quantity, 0), subtotal, savings: '0.00', coupon: null, couponIssue: null, discount: '0.00', shipping: '0.00', freeShippingGap: null, total: subtotal, taxIncluded: '3813.41', hasIssues: false, ...over };
};

export const card = (over: Partial<ProductCard> = {}): ProductCard => ({
  id: 'p1', slug: 'auralis-aura-one', name: 'Aura One Wireless Headphones', tagline: 'Immersive sound.', brand: { name: 'Auralis', slug: 'auralis' }, category: { name: 'Headphones', slug: 'headphones' },
  image: { id: 'i1', url: '/products/a.webp', alt: 'Aura One in black', isCutout: true, variantId: null }, hoverImage: null, price: '24999.00', compareAtPrice: '29999.00', discountPct: 16, priceVaries: false, saleEndsAt: null,
  ratingAvg: 4.7, ratingCount: 3, inStock: true, isNew: false, colors: [{ name: 'Obsidian', hex: '#17171c' }], defaultVariantId: 'v1', ...over,
});
