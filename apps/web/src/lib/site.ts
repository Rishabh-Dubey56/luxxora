/** The public address of the shop, used for canonical links, sitemaps and previews. */
export const SITE_URL = (process.env.WEB_URL ?? 'http://localhost:3000').replace(/\/$/, '');
