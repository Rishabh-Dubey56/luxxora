# API

REST with JSON under `/api/v1`. Browsers and scripts reach it at the shop's own address, for example `https://www.example.com/api/v1/products`.

- [Every endpoint](endpoints.md), with who may call it
- [openapi.json](openapi.json), with every parameter and body. A development server shows it at http://localhost:4000/api/docs

Both files are generated from the code, and CI fails when they are out of date. This page explains what is common to all endpoints.

- [A first request](#a-first-request)
- [Sessions](#sessions)
- [Changes need a CSRF token](#changes-need-a-csrf-token)
- [Errors](#errors)
- [Lists](#lists)
- [Repeating a request safely](#repeating-a-request-safely)
- [Confirming sensitive actions](#confirming-sensitive-actions)
- [Limits](#limits)
- [Money and dates](#money-and-dates)
- [Changing the API](#changing-the-api)

## A first request

```bash
API=http://localhost:3000/api/v1

curl "$API/products?category=headphones&inStock=true&sort=price-asc&pageSize=2"
curl "$API/products/auralis-aura-one"
```

Signing in and adding something to the cart needs cookies and a CSRF token:

```bash
JAR=$(mktemp)
TOKEN=$(curl -s -c $JAR -b $JAR "$API/auth/csrf" | node -p 'JSON.parse(require("fs").readFileSync(0)).token')

curl -s -c $JAR -b $JAR -H "x-csrf-token: $TOKEN" -H 'content-type: application/json' \
  -d '{"email":"customer@luxora.test","password":"Luxora-demo-2026"}' "$API/auth/login"

VARIANT=$(curl -s "$API/products/auralis-aura-one" | node -p 'JSON.parse(require("fs").readFileSync(0)).variants[0].id')
curl -s -c $JAR -b $JAR -H "x-csrf-token: $TOKEN" -H 'content-type: application/json' \
  -d "{\"variantId\":\"$VARIANT\",\"quantity\":1}" "$API/cart/items"
```

## Sessions

Signing in sets cookies. There are no tokens to store in a script or in the browser's storage.

| Cookie | Holds | Readable by scripts | Lifetime |
|---|---|---|---|
| `lx_at` | Access token (JWT with the session id, no roles) | no | 15 minutes |
| `lx_rt` | Refresh token, sent only to `/api/v1/auth` | no | 30 days, replaced on every use |
| `lx_sess` | `1`, says that a refresh is possible | no | 30 days |
| `lx_guest` | Token of a guest's cart and wishlist | no | 60 days |
| `lx_csrf` | CSRF token | yes, on purpose | 30 days |

When the access token has expired, the answer is `401` with the code `SESSION_EXPIRED`. Call `POST /auth/refresh` and repeat the request. Any other `401` means signed out.

If a second step is on, `POST /auth/login` answers `{"status":"mfa_required","challenge":"…"}`. Send the challenge with the code to `POST /auth/login/mfa`.

## Changes need a CSRF token

Every `POST`, `PATCH`, `PUT` and `DELETE` needs the header `x-csrf-token` with the value of the `lx_csrf` cookie. `GET /auth/csrf` creates the cookie and returns the token. Only Razorpay's webhook is exempt, because it carries its own signature.

If the browser sends an `Origin`, it must be the shop's address or one listed in `CORS_ORIGINS`.

## Errors

Every error has the same shape:

```json
{
  "statusCode": 400,
  "code": "VALIDATION",
  "message": "Check the highlighted fields",
  "fields": { "address.postalCode": "Enter a 6-digit PIN code" },
  "requestId": "5a0f3a0e-6a1e-4c58-9a3e-0f3f6f0a9d11"
}
```

Decide by `code`. `message` and `fields` are written for people and can be shown as they are. `requestId` finds the request in the logs. You can set it with the header `x-request-id`.

| Status | Common codes |
|---|---|
| 400 | `VALIDATION`, `LINK_EXPIRED`, `EMPTY_CART`, `SHIPPING`, `PAYMENT_METHOD`, `PAYMENT_NOT_VERIFIED`, `IDEMPOTENCY_KEY_REQUIRED`, `BAD_IMAGE`, `BAD_MODEL`, `REFUND_AMOUNT` |
| 401 | `UNAUTHENTICATED`, `SESSION_EXPIRED`, `SESSION_ENDED`, `BAD_CREDENTIALS`, `BAD_CODE`, `CHALLENGE_EXPIRED` |
| 403 | `FORBIDDEN`, `CSRF`, `BAD_ORIGIN`, `STEP_UP_REQUIRED`, `EMAIL_NOT_VERIFIED`, `SUSPENDED`, `NOT_PURCHASED` |
| 404 | `NOT_FOUND`, also for things that belong to someone else |
| 409 | `CART_CHANGED`, `COUPON`, `TOTAL_CHANGED`, `OUT_OF_STOCK`, `ORDER_CLOSED`, `ALREADY_PAID`, `PAYMENT_PENDING`, `CANNOT_CANCEL`, `ALREADY_ASKED`, `CANCEL_REQUESTED`, `BAD_TRANSITION`, `NOT_RETURNABLE`, `SLUG_TAKEN`, `IN_USE` |
| 413, 429 | `TOO_LARGE`, `RATE_LIMITED` (with `Retry-After` in seconds) |
| 503 | `PAYMENT_PROVIDER`, `WEBHOOK_RETRY` |

## Lists

Lists take `page` (from 1) and `pageSize`, and answer:

```json
{ "items": [], "page": 1, "pageSize": 12, "total": 35, "pageCount": 3 }
```

`GET /products` also returns `facets` with the number of products behind each category and brand and the price range. It accepts:

| Parameter | Meaning |
|---|---|
| `q` | Search text |
| `category`, `brand` | Slugs, several separated by commas |
| `minPrice`, `maxPrice`, `rating`, `discount` | Numbers. `rating=4` means four stars and more |
| `inStock` | `true` |
| `sort` | `popular`, `relevance`, `newest`, `price-asc`, `price-desc`, `rating`, `discount` |

## Repeating a request safely

`POST /orders` and `POST /payments/{id}/refund` need the header `Idempotency-Key`: 16 to 80 letters, digits, `-` or `_`. Make a new key per intention, for example a UUID when the checkout opens, and send the same key again after a lost connection. The answer is the order or refund that already exists.

## Confirming sensitive actions

Endpoints marked "confirmed" answer `403` with `STEP_UP_REQUIRED` unless the person entered their password or code in the last ten minutes. Send it to `POST /auth/step-up` and repeat the request. This covers refunds, suspending accounts, changing staff roles and switching two-step sign-in.

## Limits

Limits count per IP address and are shared by all instances. Every answer tells the limit that applied, what is left of it, and the seconds until it starts again: `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`.

| What | Limit |
|---|---|
| Reading, changing | 600 and 120 per minute |
| Signing in | 40 per 15 minutes, and far fewer failures per account |
| Registering | 10 per hour |
| Verification and reset emails | 6 per 15 minutes |
| Placing orders, payment calls | 20 and 30 per 10 minutes |
| Coupon codes | 20 per 5 minutes |
| Reviews, support requests, newsletter | 10, 6 and 8 per hour |

Lists return at most 48 products or 100 rows at once. Pictures can be 12 MB (6 MB for review photos), and JSON bodies 100 kB.

## Money and dates

Amounts are strings with two decimals in Indian rupees, such as `"24999.00"`, and include GST. Dates are ISO 8601 in UTC.

## Changing the API

1. Change the controller, and its schema in `packages/validation`.
2. Describe a new endpoint in one line in `apps/api/src/docs/summaries.ts`. The build of the documents fails when a line is missing.
3. Run `pnpm --filter @luxora/api build && pnpm --filter @luxora/api openapi`, and commit `docs`.

Additions keep `/api/v1`. A change that would break a client goes to a new version next to it.
