let warnedMissingOrigin = false;

/**
 * Where this server reaches the API. Browsers never see it: they call /api/v1 on the shop's own address.
 * When the API has a public address too, STOREFRONT_SECRET proves that a request came through this server,
 * so the API can believe the visitor's address. docs/deployment.md explains when that is needed.
 */
export function apiOrigin(): string {
  const { API_ORIGIN, STOREFRONT_SECRET, NODE_ENV } = process.env;
  const origin = (API_ORIGIN?.trim() || 'http://localhost:4000').replace(/\/+$/, '');
  if (NODE_ENV === 'production' && !warnedMissingOrigin && (!API_ORIGIN?.trim() || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin))) {
    warnedMissingOrigin = true;
    console.error('[luxora] API_ORIGIN is not set to a public backend URL in production (currently targeting localhost). Set API_ORIGIN in your hosting environment.');
  }
  return STOREFRONT_SECRET ? `${origin}/storefront/${STOREFRONT_SECRET}` : origin;
}
