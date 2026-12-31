import 'server-only';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import type { ApiError, Me, PermissionKey } from '@luxora/shared-types';
import { ApiFailure } from './api';
import { apiOrigin } from './api-origin';

/**
 * Reads from the API while rendering. The visitor's address is passed on, so rate limits count each
 * visitor and not this server. Cookies are sent only for private reads.
 */
export async function serverApi<T>(path: string, opts: { asUser?: boolean } = {}): Promise<T> {
  const incoming = await headers();
  let response: Response;
  try {
    response = await fetch(`${apiOrigin()}/api/v1${path}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'x-forwarded-for': incoming.get('x-forwarded-for') ?? '127.0.0.1',
        'user-agent': incoming.get('user-agent') ?? 'luxora-web',
        ...(opts.asUser && { cookie: (await cookies()).toString() }),
      },
    });
  } catch (err) {
    // Log the path and cause (never cookies or STOREFRONT_SECRET) so Vercel runtime logs show why the API call failed.
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`[serverApi] request failed for ${path}: ${reason}`);
    throw err;
  }
  if (response.ok) return (await response.json()) as T;
  const body = (await response.json().catch(() => null)) as ApiError | null;
  if (response.status >= 500) console.error(`[serverApi] ${path} returned HTTP ${response.status}`);
  throw new ApiFailure({ ...body, statusCode: response.status });
}

/** For pages where a missing record means the page does not exist. */
export async function serverApiOr404<T>(path: string, opts?: { asUser?: boolean }): Promise<T> {
  try {
    return await serverApi<T>(path, opts);
  } catch (err) {
    if (err instanceof ApiFailure && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  }
}

type Visitor = { state: 'user'; user: Me } | { state: 'expired' } | { state: 'guest' };

/** Who is asking, decided by the API from the session cookie. Shared by everything in one render. */
export const getVisitor = cache(async (): Promise<Visitor> => {
  const jar = await cookies();
  if (!jar.has('lx_at') && !jar.has('lx_sess')) return { state: 'guest' };
  try {
    return { state: 'user', user: await serverApi<Me>('/auth/me', { asUser: true }) };
  } catch (err) {
    if (err instanceof ApiFailure && err.status === 401) return { state: err.code === 'SESSION_EXPIRED' ? 'expired' : 'guest' };
    throw err;
  }
});

/** True when the browser holds a session, without checking it. Only used to decide what to load first. */
export const hasSessionHint = async () => (await cookies()).has('lx_sess');

/**
 * Guards private pages on the server. Returns null when the session only needs renewing, which the
 * page answers with <SessionRestore />. The API checks every request again by itself.
 */
export async function requireUser(): Promise<Me | null> {
  const visitor = await getVisitor();
  if (visitor.state === 'guest') redirect(`/login?next=${encodeURIComponent((await headers()).get('x-path') ?? '/account')}`);
  return visitor.state === 'user' ? visitor.user : null;
}

/** Staff pages do not exist for anyone without the right role, so everyone else gets a 404. */
export async function requireStaff(permission?: PermissionKey): Promise<Me | null> {
  const user = await requireUser();
  if (!user) return null;
  if (!user.permissions.length || (permission && !user.permissions.includes(permission))) notFound();
  return user;
}
