import { NextResponse, type NextRequest } from 'next/server';

const dev = process.env.NODE_ENV === 'development';
/** Extra origins for the payment sandbox in development and tests. Empty in production. */
const sandbox = process.env.PAYMENT_SANDBOX_ORIGIN ?? '';
/** The bucket or CDN with uploaded files. 3D models are fetched from it by script. */
const media = process.env.MEDIA_ORIGIN ?? '';

/**
 * Gives every page a strict Content Security Policy with a fresh nonce. Scripts run only when we wrote
 * them or one of ours loaded them, which is also how Razorpay Checkout gets in.
 */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: https:`,
    "font-src 'self'",
    `connect-src 'self' blob: data: https://*.razorpay.com ${media} ${sandbox}${dev ? ' ws:' : ''}`,
    `frame-src https://api.razorpay.com https://checkout.razorpay.com ${sandbox}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  // Lets private pages send a visitor back to where they were after signing in.
  headers.set('x-path', request.nextUrl.pathname + request.nextUrl.search);
  headers.set('content-security-policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = {
  matcher: [{ source: '/((?!api|media|_next/static|_next/image|products|models|brand|hero|favicon.ico|icon|apple-icon|robots.txt|sitemap.xml).*)', missing: [{ type: 'header', key: 'next-router-prefetch' }, { type: 'header', key: 'purpose', value: 'prefetch' }] }],
};
