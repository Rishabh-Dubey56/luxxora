<p align="center">
  <img src="apps/web/src/components/brand/logo.webp" alt="LUXORA" width="260">
</p>

# LUXORA

**Shop the extraordinary.** A complete online shop with a dark, futuristic 3D storefront, its own API and database, real order handling and a dashboard for the people who run it.

- [Project overview](#project-overview)
- [Quick start](#quick-start)
- [Brand identity](#brand-identity)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Prerequisites](#prerequisites) and [installation](#installation)
- [Environment configuration](#environment-configuration)
- [Database: setup, migrations and seeding](#database)
- [Development](#development-commands), [testing](#testing-commands) and [build](#build-commands) commands
- [Deployment](#deployment)
- [Payment sandbox](#payment-sandbox)
- [Logo and asset management](#logo-and-asset-management)
- [3D rendering and performance](#3d-rendering-and-performance)
- [Documentation](#documentation) and [known limitations](#known-limitations)

## Project overview

**Shoppers** browse by category, search with suggestions and typo tolerance, filter and sort, turn products around in 3D, open a quick view, and choose colours and sizes that each have their own price, pictures and stock. The cart and wishlist work without an account and join it after sign-in. Checkout has five steps and takes online payment through Razorpay or cash on delivery. In their account people follow orders, cancel them (once a parcel is packed they ask, and staff decide), return, exchange, download invoices, write reviews, and manage addresses, notifications, passwords, devices and two-step sign-in.

**Staff** see sales figures calculated from the real orders, and manage products with variants, images and 3D models, categories, brands, stock with a full history, orders, returns, refunds, coupons, customers, reviews, support requests, homepage banners and sections, delivery options and subscribers. Seven roles decide who can do what, the API checks every request, and an append-only log records every change.

**Money and stock are decided on the server.** Prices from the browser are ignored, an order is paid only after the payment has been checked with the provider, and two people can never buy the last item.

## Quick start

With Docker and Node.js 22.18 or newer:

```bash
node infrastructure/scripts/init-env.ts     # writes .env with fresh secrets
docker compose up --build --wait            # builds and starts everything
```

| | |
|---|---|
| Shop | http://localhost:3000 |
| Dashboard | http://localhost:3000/admin |
| Every email the shop sends | http://localhost:8025 |
| API reference | http://localhost:4000/api/docs |

The demo accounts all use the password `Luxora-demo-2026`. They exist only outside production.

| Account | What it can do |
|---|---|
| `customer@luxora.test` | A shopper with addresses, orders in several states and reviews |
| `super@luxora.test` | Super Admin: everything, including staff roles |
| `admin@luxora.test` | Admin: everything except staff roles |
| `products@luxora.test` | Product Manager: catalogue, reviews, homepage content |
| `orders@luxora.test` | Order Manager: orders, returns, refunds |
| `inventory@luxora.test` | Inventory Manager: stock |
| `support@luxora.test` | Support Manager: support requests, reviews, customer lookups |

Try the coupons `WELCOME10`, `EXTRA500` and `AUDIO15`. In the payment window of the sandbox you choose whether the payment succeeds or fails.

`docker compose down` stops the shop, and `docker compose down -v` also erases its data.

## Brand identity

| | |
|---|---|
| Name | LUXORA |
| Tagline | Shop the extraordinary. |
| Second line | Elevate your everyday. |
| Backgrounds | `#080711`, `#100D1D`, cards `#171326` |
| Accents | `#8B5CF6`, `#A855F7`, highlight `#C084FC` |
| Text | `#F8FAFC`, secondary `#A1A1AA` |
| Type | Space Grotesk for headings, Manrope for text. Both are served from this repository |

Colours, type, spacing, radii, shadows, glow, durations, layers and breakpoints are tokens at the top of [`globals.css`](apps/web/src/app/globals.css). Two motifs repeat throughout: the round lit platform from the reference film, and a single line of light. [docs/brand.md](docs/brand.md) has the rules.

## Architecture

```
 browser ──► Next.js storefront ──► NestJS API ──► PostgreSQL   orders, stock, accounts, everything that must last
              pages, images,         /api/v1   ├──► Redis        caches, rate limits, job locks
              /api/v1 and /media               ├──► S3 bucket    uploaded images and 3D models
              passed on to the API             ├──► Razorpay     payments and refunds, webhooks come back
                                               └──► SMTP/Resend  email
```

Browsers only ever talk to the shop's own address. The storefront passes `/api/v1` on to the API, so cookies stay first-party and the API needs no cross-origin access.

```
apps/web                 storefront and dashboard (Next.js, App Router)
apps/api                 REST API (NestJS): auth, products, cart, checkout, orders, payments, admin …
packages/shared-types    types, roles, permissions and order rules used by both
packages/validation      one set of Zod schemas for the API and the forms
packages/config          TypeScript settings
prisma                   schema, migrations, seed and the generated client
tools/razorpay-sandbox   local stand-in for Razorpay
tools/studio             scripts that modelled and photographed the demo products
tests/e2e                browser tests (Playwright)
infrastructure           Docker images, hosting files, backup, restore, monitoring, smoke test
docs                     the documents listed below
```

[docs/architecture.md](docs/architecture.md) explains how the parts work together and why.

## Technology stack

| Part | Built with |
|---|---|
| Storefront | Next.js 16, React 19, TypeScript 6, Tailwind CSS 4, Framer Motion, Three.js with React Three Fiber and Drei, TanStack Query, Zustand, React Hook Form, Zod, Lucide |
| API | Node.js 22, NestJS 12, Prisma 7, PostgreSQL 16, Redis 7, Argon2id, Pino, OpenAPI |
| Services | Razorpay, cash on delivery, any S3-compatible storage, Resend or SMTP, Google sign-in |
| Quality | Vitest, Testing Library, Playwright, axe, ESLint with type-aware rules, GitHub Actions |
| Hosting | Docker, Docker Compose, Caddy; files for Vercel and Render |

## Prerequisites

- Node.js 22.18 or newer. Versions 24 and 26 work too
- pnpm 10: `npm install -g pnpm@10`
- PostgreSQL 16 and Redis 7. `docker compose up -d --wait postgres redis` starts both
- Docker, if you want the quick start, the databases above or the images

## Installation

```bash
pnpm install
pnpm env:init                                 # writes .env with fresh secrets, never overwrites one
docker compose up -d --wait postgres redis    # or use your own, and set DATABASE_URL and REDIS_URL in .env
pnpm build:packages
pnpm db:deploy                                # creates the tables
pnpm db:seed                                  # adds the demo catalogue, accounts and orders
```

Then start the shop in two terminals:

```bash
pnpm sandbox      # the payment sandbox on port 4100
pnpm dev          # the API on port 4000 and the storefront on port 3000
```

Emails are written to `apps/api/storage/mail` as HTML and text files.

## Environment configuration

`.env` in the root serves every app during development. It is ignored by Git, and `.env.example` holds placeholders only. Production settings live in your host's dashboard, or in `production.env` on your own server.

| Variable | Purpose |
|---|---|
| `DATABASE_URL`, `REDIS_URL` | PostgreSQL and Redis |
| `WEB_URL` | The address people open. Used for links, emails and origin checks |
| `API_ORIGIN` | Where the storefront's server reaches the API |
| `STOREFRONT_SECRET` | Only when storefront and API run on different hosts, such as Vercel and Render. The same value on both |
| `JWT_ACCESS_SECRET`, `CSRF_SECRET` | Two different random values |
| `DATA_ENCRYPTION_KEY` | 32 random bytes in base64. Encrypts two-step secrets and queued emails |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Payments. Leave all three empty to offer cash on delivery only |
| `MAIL_DRIVER`, `SMTP_URL` or `RESEND_API_KEY`, `MAIL_FROM` | Email |
| `MEDIA_DRIVER`, `S3_*`, `MEDIA_ORIGIN` | Uploaded images and 3D models |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in. The button appears when both are set |
| `SELLER_NAME`, `SELLER_ADDRESS`, `SELLER_GSTIN` | Printed on invoices |

[docs/configuration.md](docs/configuration.md) lists every variable with its default. The API checks all of them when it starts and names whatever is missing. In production it also refuses unsafe values, such as plain http, example secrets or the payment sandbox.

## Database

```bash
pnpm db:deploy     # apply the migrations that are missing. This is what production runs
pnpm db:migrate    # after changing prisma/schema.prisma: write a new migration and apply it
pnpm db:generate   # rebuild the typed client
pnpm db:seed       # add demo data. Rows that already exist are left alone
pnpm db:reset      # erase the development database, migrate and seed again
```

The seed takes two switches. `SEED_DEMO=false` leaves out people, orders and reviews, and `SEED_CATALOG=false` adds only roles, delivery options and homepage sections. Demo people, orders and reviews are never created when `NODE_ENV=production`.

`pnpm admin:create you@example.com "Your Name"` creates a Super Admin. It asks for a password, or reads `ADMIN_PASSWORD`.

[docs/database.md](docs/database.md) describes the tables, the rules PostgreSQL enforces, locking, and backups.

## Development commands

| Command | What it does |
|---|---|
| `pnpm dev` | API and storefront with live reload |
| `pnpm sandbox` | Payment sandbox |
| `pnpm lint` | ESLint for the whole repository |
| `pnpm typecheck` | TypeScript for every package |
| `pnpm --filter @luxora/api openapi` | Rewrites `docs/openapi.json` and `docs/endpoints.md` after an API change (build the API first) |

## Testing commands

PostgreSQL and Redis must be running. The tests use their own databases, `luxora_test` and `luxora_e2e`, and create them when needed.

```bash
pnpm test                                     # validation rules, storefront components, API unit and integration tests
pnpm --filter @luxora/api test:unit           # one part only
pnpm --filter @luxora/api test:integration
pnpm --filter @luxora/web test

pnpm build                                    # browser tests run against the production build
pnpm --filter @luxora/e2e exec playwright install chromium
pnpm test:e2e                                 # needs ports 3000, 4000 and 4100, so stop `pnpm dev` first
```

The integration tests send real HTTP requests to the API with real PostgreSQL and Redis, including eight buyers racing for the last three units, repeated webhooks and forged payment signatures. The browser tests cover registration, sign-in, browsing, search, wishlist, cart, checkout, payments, orders and the dashboard on a desktop and a phone screen, with failures as well as successes, and check accessibility with axe.

## Build commands

```bash
pnpm build                 # every package, the API and the storefront
pnpm start                 # runs both builds
docker compose build       # the two images
```

`API_ORIGIN`, `WEB_URL` and `MEDIA_ORIGIN` become part of the storefront's build. Build again after changing one of them.

## Deployment

Three ways are described step by step in [docs/deployment.md](docs/deployment.md):

1. **Your own server** with Docker Compose. Caddy fetches the HTTPS certificate.
2. **Vercel and Render**, with the storefront on Vercel and the API, PostgreSQL and Redis on Render.
3. **Any other host** that runs containers, such as AWS or Railway.

After every deploy, `pnpm smoke https://www.example.com` checks the running shop from the outside.

## Payment sandbox

Without a Razorpay account the shop uses the bundled sandbox. It follows Razorpay's public API, including signatures, webhooks and refunds, and no money moves. The API refuses to start with it in production, so a sandbox payment can never pass for a real one.

To use Razorpay's own test mode, put the test keys from the Razorpay dashboard into `.env` and remove `RAZORPAY_API_URL`, `RAZORPAY_SCRIPT_URL` and `PAYMENT_SANDBOX_ORIGIN`. [docs/payments.md](docs/payments.md) covers that, webhooks, refunds, cash on delivery and going live.

## Logo and asset management

The logo comes from one file in [`apps/web/brand-source`](apps/web/brand-source). `pnpm brand:build` makes every size from it: navigation, emails, invoices, browser and app icons, and link previews. It trims empty margins, scales and pads, and never redraws, recolours or stretches.

Today that file is the uploaded photograph, `logo-upload.jpeg`. To use the original artwork, put it next to it as `logo.svg` or `logo.png`, run `pnpm brand:build` and build the shop again. Nothing else changes, whatever shape the logo has.

Product pictures and 3D models added in the dashboard go to `MEDIA_LOCAL_DIR` or your bucket. The demo products are original: [`tools/studio`](tools/studio) modelled and photographed them, so there are no third-party licences to clear. [docs/brand.md](docs/brand.md) has the details.

## 3D rendering and performance

Live 3D runs where it helps: the opening scene, the products on the glowing platform, and the 3D view on product pages. Everywhere else depth comes from light CSS transforms.

- **It waits its turn.** The page is complete without it. The 3D code loads when the browser is idle, and a still picture of the same scene holds the place until the first frame is ready.
- **It only runs where it runs well.** Phones, small machines, data saving, software rendering and `prefers-reduced-motion` get the still pictures. The rules are in [`use-3d.ts`](apps/web/src/lib/use-3d.ts).
- **It adapts.** Resolution drops when frames take too long, and the scene hands over to the picture when that is not enough. Nothing is drawn while the scene is off screen.
- **The visitor decides.** A button in the hero turns 3D on or off, and the choice is remembered.
- **Models are small.** The 35 demo models are 3.9 MB together, packed with Meshopt and WebP textures. The command is in [docs/brand.md](docs/brand.md).

The opening scene plays once per visit. To see it again, open a private window or delete the cookie `lx_intro`.

## Documentation

| Document | Contents |
|---|---|
| [architecture.md](docs/architecture.md) | How the parts work together, the main flows and the reasons behind them |
| [database.md](docs/database.md) | Tables, constraints, transactions, retention, backups |
| [api.md](docs/api.md) | Sessions, CSRF, errors, paging, limits. [Every endpoint](docs/endpoints.md) and [openapi.json](docs/openapi.json) are generated from the code |
| [security.md](docs/security.md) | What is protected, how, and which test proves it |
| [payments.md](docs/payments.md) | Sandbox, Razorpay test and live mode, webhooks, refunds, cash on delivery |
| [configuration.md](docs/configuration.md) | Every environment variable |
| [deployment.md](docs/deployment.md) | Hosting, launch checklist, monitoring, backups, updates |
| [brand.md](docs/brand.md) | Logo, design tokens, motion, product studio |

## Known limitations

- The shop has not been deployed to a public host, and it has not taken a payment through Razorpay's own servers. Both need your accounts. [docs/deployment.md](docs/deployment.md) lists what is left to do.
- Everything here was tried on Linux. The commands are written to work on macOS and Windows as well, but have not been run there yet.
- The browser tests run in Chromium. A complete purchase, the 3D view and the dashboard were also tried in WebKit (the engine of Safari) and Firefox, on a desktop and at phone width. Real iPhones and Android phones have not been tried yet.
- The active logo is the vector wordmark at `apps/web/brand-source/logo.svg`, replacing the original uploaded sign photo (`logo-upload.jpeg`, which read "LUXXORA"). Replace `logo.svg` when supplying custom artwork.
- Brands, products, people, orders and reviews in the demo data are fictional.
- The privacy, terms, shipping and returns pages describe what the software does. Have them reviewed for your business before launch.
- Sign in with Apple, codes by SMS and push notifications were optional in the brief and are not built.
- Prices are in Indian rupees and include GST. Delivery is within India.
