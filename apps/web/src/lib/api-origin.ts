/**
 * Where this server reaches the API. Browsers never see it: they call /api/v1 on the shop's own address.
 * When the API has a public address too, STOREFRONT_SECRET proves that a request came through this server,
 * so the API can believe the visitor's address. docs/deployment.md explains when that is needed.
 */
export function apiOrigin(): string {
  const { API_ORIGIN = 'http://localhost:4000', STOREFRONT_SECRET } = process.env;
  return STOREFRONT_SECRET ? `${API_ORIGIN}/storefront/${STOREFRONT_SECRET}` : API_ORIGIN;
}
