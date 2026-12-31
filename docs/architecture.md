# Architecture

- [The parts](#the-parts)
- [How a page is made](#how-a-page-is-made)
- [Inside the API](#inside-the-api)
- [Placing and paying for an order](#placing-and-paying-for-an-order)
- [Life of an order](#life-of-an-order)
- [Background work](#background-work)
- [Caching](#caching)
- [Search](#search)
- [Errors, logs and metrics](#errors-logs-and-metrics)
- [Inside the storefront](#inside-the-storefront)
- [Testing](#testing)
- [Decisions worth knowing](#decisions-worth-knowing)

## The parts

```mermaid
flowchart LR
  B[Browser] -->|pages, /api/v1, /media| W[Next.js storefront]
  B -->|payment window| RZ[Razorpay]
  W -->|HTTP| A[NestJS API]
  A --> P[(PostgreSQL)]
  A --> R[(Redis)]
  A --> S[(S3 bucket)]
  A --> M[SMTP or Resend]
  A -->|orders, captures, refunds| RZ
  RZ -->|signed webhooks| A
  B -->|uploaded pictures and models| S
```

| Part | Responsibility | State it keeps |
|---|---|---|
| `apps/web` | Renders pages, holds the design system and the 3D scenes, passes `/api/v1` and `/media` on to the API | None |
| `apps/api` | Every rule about money, stock, access and orders | None in the process, so it can run as several instances |
| PostgreSQL | The only source of truth | Everything that must last |
| Redis | Caches, rate limits, job locks, cached sessions | Nothing that cannot be lost |
| S3 bucket | Uploaded pictures and 3D models | Files with random names that never change |

Two shared packages keep both sides in agreement. `@luxora/validation` holds one set of Zod schemas: the API validates every request with them, and the forms use the same ones, so a message next to a field is the one the server would give. `@luxora/shared-types` holds the response types, the roles and permissions, and the table of allowed order changes.

## How a page is made

1. The browser asks the storefront for a page. `src/proxy.ts` adds a Content Security Policy with a fresh nonce.
2. Public pages are rendered on the server with data read straight from the API (`src/lib/server-api.ts`). Search engines and slow phones get complete pages.
3. In the browser, the cart, wishlist and account data load through TanStack Query (`src/lib/queries.ts`). They are never part of the server's HTML, so a shared cache could not leak them.
4. Changes go to `/api/v1` on the shop's own address. The storefront rewrites them to the API, which keeps cookies first-party.
5. Private pages are guarded twice: the server redirects or answers 404 before rendering, and the API checks every request again.

When the access token has expired, the API answers `SESSION_EXPIRED`. The client renews the session once for all waiting requests and repeats them, so nobody notices.

## Inside the API

Each folder in `apps/api/src` is one subject with its controller and services.

| Folder | Subject |
|---|---|
| `auth` | Registration, sign-in, sessions, two-step sign-in, Google, CSRF, guards |
| `users` | Profile, addresses, preferences, devices |
| `products`, `categories` | Catalogue, prices, search, brands |
| `inventory` | The only code that changes stock |
| `cart`, `wishlist`, `coupons`, `shipping`, `checkout` | What a shopper is about to buy, and what it costs |
| `orders` | Placing orders, their life, returns, invoices, emails about them |
| `payments` | Razorpay, webhooks, refunds |
| `reviews`, `support`, `content`, `notifications` | Reviews, requests, homepage and newsletter, email and in-app messages |
| `admin` | Dashboard figures, customers, staff, stock and audit pages |
| `media` | Uploads and storage |
| `jobs`, `health`, `docs`, `common`, `config` | Timers, health and metrics, the API document, shared helpers, settings |

A request passes through the same steps every time:

```
request id and log ► rate limit ► CSRF ► sign-in ► permission ► validation ► controller ► service ► one error shape
```

The defaults are the safe ones. A route needs a signed-in person unless it says `@Public` or `@OptionalAuth`, and a route under `/admin` that does not name a permission is refused.

## Placing and paying for an order

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as PostgreSQL
  participant R as Razorpay
  B->>A: POST /orders with an Idempotency-Key
  A->>D: in one transaction: lock the cart, read prices again,<br/>hold the stock, spend the coupon, write order and payment, empty the cart
  A-->>B: order, status PENDING
  B->>A: POST /payments/create
  A->>R: create a Razorpay order for the amount in our order
  A-->>B: public key and Razorpay order id
  B->>R: the customer pays in Razorpay's window
  R-->>B: payment id and signature
  B->>A: POST /payments/verify
  A->>A: check the signature
  A->>R: read the payment back
  A->>D: compare order, amount and currency, then confirm the order
  R->>A: webhook with the same news, signed
  A->>D: already done, so nothing changes
```

- **The browser never decides.** It sends what to buy, never what it costs. If the total it showed differs from the current one, the API answers `TOTAL_CHANGED` and the shopper looks again.
- **One key, one order.** Pressing the button twice, or losing the connection, returns the same order.
- **Either path is enough.** The verification call and the webhook end in the same function, `settle`, with the order row locked. Whichever comes second finds the work done.
- **Stock is held, then sold.** An unpaid order holds its stock for 30 minutes. If nobody pays, the API asks Razorpay one last time, then cancels the order, frees the stock and puts the items back in the cart.

Cash on delivery follows its own path: the order waits until the customer confirms it with the link in the email or the button on the order page, for at most 48 hours. It counts as paid only after staff record that the courier collected the cash. [payments.md](payments.md) covers both.

## Life of an order

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> CONFIRMED: paid, or cash on delivery confirmed
  CONFIRMED --> PROCESSING
  PROCESSING --> PACKED
  PACKED --> SHIPPED: needs a tracking number
  SHIPPED --> OUT_FOR_DELIVERY
  OUT_FOR_DELIVERY --> DELIVERED
  DELIVERED --> RETURN_REQUESTED: within 7 days
  RETURN_REQUESTED --> RETURNED: goods are back
  RETURN_REQUESTED --> DELIVERED: declined or exchanged
  RETURNED --> REFUNDED
  PENDING --> CANCELLED
  CONFIRMED --> CANCELLED
  PROCESSING --> CANCELLED
  PACKED --> CANCELLED: by staff
  SHIPPED --> CANCELLED: by staff
  OUT_FOR_DELIVERY --> CANCELLED: by staff
  CANCELLED --> REFUNDED: money went back
  REFUNDED --> [*]
```

The table is `ORDER_TRANSITIONS` in `packages/shared-types/src/orders.ts`. One function, `OrderFlow.move`, changes a status, and it refuses anything the table does not allow. Every change is written to the order's timeline with who did it.

**Cancelling.** Until an order is packed, the customer cancels it alone and a paid one is refunded at once. From then on the same button sends a request, once per order. Staff see it on the dashboard and on the order. They cancel the order or answer why it is not possible, and the customer reads the answer in an email and on the order page. A packed parcel cannot be marked as shipped before the request has an answer.

An order keeps a copy of everything that was bought: names, options, SKU, prices, tax and picture. Renaming, repricing or archiving a product later changes nothing in old orders or invoices.

## Background work

Jobs run on timers inside the API (`src/jobs`). A Redis lock makes sure that only one instance runs a job at a time, and every job is safe to repeat.

| Job | Every | What it does |
|---|---|---|
| `email` | 5 seconds | Sends what is waiting in the outbox |
| `expire-orders` | minute | Closes unpaid and unconfirmed orders, after asking Razorpay |
| `payment-retries` | minute | Repeats webhooks and refunds that could not be finished |
| `offer-prices` | minute | Starts and ends timed offers in the listings |
| `cleanup` | hour | Deletes old sessions, tokens, guest carts and sent emails |

Emails use an outbox. The row is written in the same transaction as the change it announces, so no email is sent for an order that was rolled back, and none is lost in a crash. A unique key per message prevents duplicates when a webhook or job repeats. After six failed attempts a message is marked as failed and counted in the metrics.

## Caching

Redis caches public catalogue answers for 20 to 120 seconds. Keys contain a version number, and saving anything in the dashboard raises that number, so changes show at once. Product pages take their text from the cache and their stock from the database. If Redis is down, reads go to PostgreSQL. Ordinary limits are then skipped, while sensitive routes such as sign-in stay closed.

Answers of the API carry `Cache-Control: no-store`. Accounts, carts and payments are never kept in a shared cache. Uploaded pictures and models have long lifetimes because their names change with their contents, and so does the logo. The demo products in `public` keep their names, so browsers hold them for a week.

## Search

`PostgresSearch` implements the abstract class `SearchProvider` (`src/products/search.ts`). It combines three things in one indexed query: full-text search with English word forms, prefix matching for half-typed words, and trigram similarity for typos. The filters count what each other choice would show. To move to Meilisearch, OpenSearch or a similar service, write another `SearchProvider` and bind it in `catalog.module.ts`. Nothing else changes.

## Errors, logs and metrics

Every failure has the same shape: `{ statusCode, code, message, fields?, requestId }`. `code` is stable, `message` can be shown to people. Unexpected errors are logged in full and answered vaguely.

Logs are JSON lines with the request id. They contain no bodies, cookies, query strings or tokens. `GET /api/v1/metrics` serves Prometheus metrics to whoever sends `METRICS_TOKEN`: duration per route, and counts of orders, payments, refunds, webhooks and emails. The alerts in `infrastructure/deployment/monitoring` use them.

## Inside the storefront

```
src/app/(shop)      shop pages, and the account area in account/
src/app/(auth)      sign in, register, verify, reset
src/app/admin       the dashboard
src/components/ui   buttons, fields, dialogs, messages, badges
src/components/three, hero    3D scenes
src/components/…    one folder per subject
src/lib             API client, server reads, queries, small stores, formatting
```

- **Server data** lives in TanStack Query. **Interface state**, such as open drawers, lives in one small Zustand store.
- **Forms** use `useApiForm`: React Hook Form with a shared schema, plus the server's field messages next to the right fields.
- **Sensitive actions** answer `STEP_UP_REQUIRED`. The client then asks for the password or code in a dialog and repeats the request.
- **Motion** uses Framer Motion for pages, dialogs, cards and reveals, and leaves it out for people who prefer less motion. [brand.md](brand.md) has the 3D rules.

## Testing

| Level | Where | What it proves |
|---|---|---|
| Unit | next to the code in `apps/api/src`, `packages/validation` | Prices, tax, coupons, codes, encryption, settings, every validation rule |
| Integration | `apps/api/test` | The real API over HTTP with PostgreSQL, Redis and the payment sandbox: access, races, webhooks, refunds, email, storage |
| Component | `apps/web/test` | Forms, cart, payment steps, session renewal, responsive behaviour |
| Browser | `tests/e2e` | The production build from registration to refund, desktop and phone, failures included, with accessibility checks |

CI also checks types, lint rules, that `docs/openapi.json` matches the code, that both images build and pass the smoke test, and that no dependency has a known serious vulnerability.

## Decisions worth knowing

- **One address for the shop and the API.** It avoids cross-site cookies and leaves the CORS list nearly empty. The price is one extra hop through the storefront's server.
- **Jobs inside the API instead of a queue service.** The load of a shop this size does not need one, and there is one thing less to run. `JOBS_ENABLED=false` turns them off on instances that should only answer requests.
- **Figures copied onto products.** Lowest price, discount, rating, sales and availability are stored on the product row, so a listing with filters stays one indexed query. The transaction that changes the source also changes the copy.
- **An account to order.** Browsing, cart and wishlist work for guests. Ordering needs a verified email address, because returns, refunds and invoices depend on it.
- **Money as text.** Amounts travel as `"24999.00"` and are decimals in the database. No floating point touches them.
