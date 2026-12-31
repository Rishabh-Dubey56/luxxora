/**
 * Checks a running shop from the outside, without an account and without changing anything:
 *
 *   node infrastructure/scripts/smoke.ts https://www.example.com
 *
 * Run it after every deploy. It exits with 1 when something a visitor or an attacker would notice is wrong.
 */
const site = new URL(process.argv[2] ?? 'http://localhost:3000').origin;
const api = `${site}/api/v1`;
const https = site.startsWith('https:');
let failed = 0;

const get = (url: string, init: RequestInit = {}) => fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000), ...init });
async function check(name: string, run: () => Promise<string | false>) {
  try {
    const problem = await run();
    if (problem) failed++;
    console.log(problem ? `✗ ${name}: ${problem}` : `✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`✗ ${name}: ${err instanceof Error ? `${err.message} ${(err.cause as { code?: string } | undefined)?.code ?? ''}` : String(err)}`);
  }
}
const status = (path: string, wanted: number, init?: RequestInit) => async () => {
  const r = await get(path.startsWith('http') ? path : site + path, init);
  return r.status !== wanted && `answered ${r.status} instead of ${wanted}`;
};

const home = await get(site).catch(() => null);
if (!home) {
  console.log(`✗ Nothing answers at ${site}`);
  process.exit(1);
}
const html = await home.text();

await check('The homepage opens', async () => home.status !== 200 && `answered ${home.status}`);
await check('Pages carry the security headers', async () => {
  const wanted = ['content-security-policy', 'x-content-type-options', 'referrer-policy', ...(https ? ['strict-transport-security'] : [])];
  const missing = wanted.filter((h) => !home.headers.has(h));
  return missing.length > 0 && `missing ${missing.join(', ')}`;
});
await check('Links point at this address', async () => {
  const canonical = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];
  return !!canonical && new URL(canonical).origin !== site && `the shop was built with WEB_URL=${new URL(canonical).origin}`;
});
await check('The API, PostgreSQL and Redis answer', async () => {
  const r = await get(`${api}/health/ready`);
  return r.status !== 200 && `${r.status} ${await r.text()}`;
});
await check('The catalogue has products', async () => {
  const { total } = (await (await get(`${api}/products?pageSize=1`)).json()) as { total: number };
  return !total && 'no products yet. Add some in the admin dashboard';
});
await check('A product page and its picture open', async () => {
  const { items } = (await (await get(`${api}/products?pageSize=1`)).json()) as { items: { slug: string; image: { url: string } | null }[] };
  const first = items[0];
  if (!first) return 'no product to open';
  const page = await get(`${site}/product/${first.slug}`);
  if (page.status !== 200) return `the page answered ${page.status}`;
  if (!first.image) return false;
  const picture = await get(`${site}/_next/image?url=${encodeURIComponent(first.image.url)}&w=384&q=75`, { headers: { accept: 'image/avif,image/webp' } });
  return picture.status !== 200 && `the picture answered ${picture.status}. Is MEDIA_ORIGIN right?`;
});
await check('An unknown page answers 404', status('/no-such-page', 404));
await check('robots.txt and the sitemap open', async () => (await status('/robots.txt', 200)()) || (await status('/sitemap.xml', 200)()));
await check('Strangers cannot read the admin API', status(`${api}/admin/dashboard`, 401));
await check('Strangers cannot read orders', status(`${api}/orders`, 401));
await check('A change without a CSRF token is refused', status(`${api}/cart/items`, 403, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }));
await check('A payment webhook with a made-up signature is refused', status(`${api}/payments/webhook`, 400, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', 'x-razorpay-signature': '0'.repeat(64), 'x-razorpay-event-id': 'smoke' } }));
await check('Visitors cannot make up their address', async () => {
  // A made-up address that worked would start with a fresh allowance.
  const left = async (headers?: Record<string, string>) => Number((await get(`${api}/content/config`, { headers })).headers.get('ratelimit-remaining') ?? NaN);
  const fooled = async () => (await left()) <= (await left({ 'x-forwarded-for': `203.0.113.${1 + Math.floor(Math.random() * 250)}` }));
  // Twice, because the count also starts again every minute.
  return (await fooled()) && (await fooled()) && 'the API believes any X-Forwarded-For. See "Checking the client address" in docs/deployment.md';
});
await check('Metrics are hidden', status(`${api}/metrics`, 404));
if (https) {
  await check('Cookies are marked Secure', async () => {
    const cookies = (await get(`${api}/auth/csrf`)).headers.getSetCookie();
    return !(cookies.length && cookies.every((c) => /;\s*secure/i.test(c))) && 'the API runs without NODE_ENV=production';
  });
  await check('Plain http is sent to https', async () => {
    const r = await get(site.replace('https:', 'http:'));
    return !(r.status >= 300 && r.status < 400 && r.headers.get('location')?.startsWith('https:')) && `answered ${r.status}`;
  });
  await check('No test payment address is left in the pages', async () => /\/\/localhost|sandbox/i.test(home.headers.get('content-security-policy') ?? '') && 'PAYMENT_SANDBOX_ORIGIN is still set');
}

await check('The shop tells what is switched on', async () => {
  const { razorpay, cod, googleLogin } = (await (await get(`${api}/content/config`)).json()) as { razorpay: { enabled: boolean; mode: string }; cod: { enabled: boolean }; googleLogin: boolean };
  console.log(`  Online payment: ${razorpay.enabled ? `on, ${razorpay.mode} mode` : 'off'}. Cash on delivery: ${cod.enabled ? 'on' : 'off'}. Google sign-in: ${googleLogin ? 'on' : 'off'}.`);
  return false;
});
console.log(failed ? `\n${failed} of the checks failed.` : '\nAll checks passed.');
process.exit(failed ? 1 : 0);
