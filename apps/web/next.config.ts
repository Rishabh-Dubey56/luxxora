import path from 'node:path';
import type { NextConfig } from 'next';
import { apiOrigin } from './src/lib/api-origin';

// One .env at the root of the repository serves every app. Hosts that set real variables have no such file.
try {
  process.loadEnvFile(path.join(import.meta.dirname, '../../.env'));
} catch {
  // Nothing to load.
}

const api = apiOrigin();
/** Set when uploads live on a CDN or bucket, for example https://media.example.com */
const media = process.env.MEDIA_ORIGIN;

const config: NextConfig = {
  // The Docker image copies a self-contained server. `next start` wants the ordinary build.
  output: process.env.NEXT_STANDALONE ? 'standalone' : undefined,
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  turbopack: { root: path.join(import.meta.dirname, '../..') },
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  images: {
    formats: ['image/avif', 'image/webp'],
    qualities: [75, 88],
    minimumCacheTTL: 86_400,
    localPatterns: ['/products/**', '/media/**', '/hero/**'].map((pathname) => ({ pathname, search: '' })),
    remotePatterns: media ? [new URL(`${media}/**`)] : [],
  },
  rewrites: async () => [
    { source: '/api/v1/:path*', destination: `${api}/api/v1/:path*` },
    { source: '/media/:path*', destination: `${api}/media/:path*` },
  ],
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }] : []),
      ],
    },
    { source: '/:dir(products|models|hero)/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' }] },
  ],
};

export default config;
