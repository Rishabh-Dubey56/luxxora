import { BRAND, type ApiError } from '@luxora/shared-types';

export class ApiFailure extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  constructor(body: Partial<ApiError> & { statusCode: number }) {
    super(body.message ?? 'Something went wrong. Try again.');
    this.name = 'ApiFailure';
    this.status = body.statusCode;
    this.code = body.code ?? 'UNKNOWN';
    this.fields = body.fields ?? {};
  }
}

const BASE = '/api/v1';
const SAFE = new Set(['GET', 'HEAD']);

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function readCookie(name: string): string | undefined {
  const row = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return row && decodeURIComponent(row.slice(name.length + 1));
}

let csrf: Promise<string> | null = null;
/** `renew` skips the cookie. A token stops working when the shop changes the secret that signs it. */
function csrfToken(renew = false): Promise<string> {
  const existing = readCookie('lx_csrf');
  if (existing && !renew) return Promise.resolve(existing);
  csrf ??= fetch(`${BASE}/auth/csrf`)
    .then((r) => r.json() as Promise<{ token: string }>)
    .then((b) => b.token)
    .finally(() => (csrf = null));
  return csrf;
}

let refreshing: Promise<boolean> | null = null;
/** One refresh at a time, shared by every request that hit an expired session. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= send('/auth/refresh', { method: 'POST' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => (refreshing = null));
  return refreshing;
}

/** Set by the step-up dialog. Resolves true once the person has confirmed their password or code. */
let askStepUp: (() => Promise<boolean>) | null = null;
export const onStepUp = (handler: typeof askStepUp) => void (askStepUp = handler);

async function request(path: string, { method = 'GET', body, headers, signal }: Options, newToken: boolean): Promise<Response> {
  const form = body instanceof FormData;
  return fetch(`${BASE}${path}`, {
    method,
    signal,
    headers: {
      ...(!SAFE.has(method) && { 'x-csrf-token': await csrfToken(newToken) }),
      ...(body !== undefined && !form && { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
}

/**
 * Calls the LUXORA API from the browser. Cookies travel by themselves because the API shares the shop's
 * origin. An outdated CSRF token or session is renewed once, and a sensitive action asks for confirmation,
 * then the request is repeated.
 */
async function send(path: string, options: Options): Promise<Response> {
  let renewed = false;
  let confirmed = false;
  let newToken = false;
  for (;;) {
    let response: Response;
    try {
      response = await request(path, options, newToken);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      throw new ApiFailure({ statusCode: 0, code: 'OFFLINE', message: `We could not reach ${BRAND.name}. Check your connection and try again.` });
    }
    if (response.ok) return response;
    const failure = new ApiFailure({ ...(await readJson<ApiError>(response)), statusCode: response.status });
    if (failure.code === 'CSRF' && !newToken) {
      newToken = true;
      continue;
    }
    if (failure.code === 'SESSION_EXPIRED' && !renewed && path !== '/auth/refresh') {
      renewed = true;
      // When renewal fails the API clears the hint cookie, so the retry is answered as a guest.
      await refreshSession();
      continue;
    }
    if (failure.code === 'STEP_UP_REQUIRED' && !confirmed && askStepUp) {
      confirmed = true;
      if (await askStepUp()) continue;
    }
    throw failure;
  }
}

const readJson = async <T>(response: Response) => (response.headers.get('content-type')?.includes('json') ? ((await response.json()) as T) : null);

export const api = async <T = unknown>(path: string, options: Options = {}): Promise<T> => (await readJson<T>(await send(path, options))) as T;

/** Saves a file the API makes, such as an invoice, under the name the API gives it. */
export async function download(path: string): Promise<void> {
  const response = await send(path, {});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await response.blob());
  link.download = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? 'luxora';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

export const messageOf = (err: unknown): string => (err instanceof ApiFailure ? err.message : 'Something went wrong. Try again.');
