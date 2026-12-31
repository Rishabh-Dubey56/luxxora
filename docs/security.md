# Security

This page says what is protected, how, where the code is, and which test proves it. The last section lists what only the owner of the shop can do.

- [Principles](#principles)
- [Accounts and sessions](#accounts-and-sessions)
- [Who may do what](#who-may-do-what)
- [Requests from the browser](#requests-from-the-browser)
- [Money and stock](#money-and-stock)
- [Input, output and uploads](#input-output-and-uploads)
- [Secrets and stored data](#secrets-and-stored-data)
- [Records](#records)
- [Dependencies and images](#dependencies-and-images)
- [What is left to you](#what-is-left-to-you)
- [When something goes wrong](#when-something-goes-wrong)

## Principles

1. **The server decides.** Prices, totals, roles, stock and payment results from the browser are never used.
2. **Closed by default.** A route needs a signed-in person unless it says otherwise. An admin route without a named permission is refused, and a test walks through every admin route to prove it.
3. **The database is the last line.** Constraints and append-only triggers hold even if the application has a bug.
4. **Bad settings stop the start.** In production the API refuses http addresses, example secrets, the payment sandbox, mail written to disk, raised rate limits and a missing number of proxies (`apps/api/src/config/env.ts`).

## Accounts and sessions

| Threat | Protection | Test |
|---|---|---|
| Stolen password database | Argon2id with 19 MiB of memory and 2 passes, a salt per password, and new hashes when the settings are raised | `auth.int` |
| Guessing passwords | 5 failures per account and address, or 25 per account, close sign-in for 15 minutes. There are limits per IP address on top | `auth.int` "slows down guessing" |
| Finding out who has an account | Registration, sign-in and password reset give the same answer for known and unknown addresses. The time to check a password is the same too | `auth.int` |
| Stolen cookies | Session cookies are `HttpOnly`, `Secure` in production and `SameSite`. Access tokens live 15 minutes and carry no roles | `auth.int` "sets HttpOnly cookies" |
| Replayed refresh tokens | Every refresh replaces the token. An old one presented again ends the whole session | `auth.int` "rotates refresh tokens" |
| Sessions that outlive a decision | Changing or resetting a password, suspending an account and "sign out everywhere" end sessions at once, because every request checks the session on the server | `auth.int`, `access.int`, browser tests |
| Reused links | Verification and reset links work once, and expire after 24 hours and 45 minutes | `auth.int` |
| A stolen password alone | Optional two-step sign-in with an authenticator app. Each code works once, and there are ten single-use recovery codes | `auth.int`, browser tests |
| An unlocked laptop | Refunds, suspensions, staff roles and two-step settings ask for the password or code again | `access.int` "asks for the password again" |
| Google sign-in tricks | PKCE, state, nonce and a check of Google's signature. An address that Google has not verified is refused, and a password that someone set on an unproven address is discarded | `services.int` |

## Who may do what

Seven roles hold 17 permissions (`packages/shared-types/src/access.ts`). The API reads them from the database for every session and caches them for at most a minute. Changing a role clears that cache, so it applies to the next request.

| Role | Can |
|---|---|
| Customer | Nothing in the dashboard |
| Product Manager | Products, categories, brands, reviews, homepage content |
| Order Manager | Orders, returns, refunds, customer lookups |
| Inventory Manager | Stock |
| Support Manager | Support requests, reviews, customer and order lookups |
| Admin | Everything except staff roles |
| Super Admin | Everything |

- The dashboard hides what a person may not do, but that is only for comfort. Pages are refused on the server, and the API checks again.
- An order, address or return of someone else reads as "not found".
- An Admin cannot suspend or change staff. The last Super Admin cannot be removed, and nobody can change their own roles.
- Tests: `access.int` tries every admin route as a guest and as a customer, and `admin-access.spec.ts` checks each staff role in a browser.

## Requests from the browser

| Threat | Protection |
|---|---|
| Cross-site request forgery | `SameSite` cookies, a signed token in the header `x-csrf-token`, and a check of `Origin`. Only the payment webhook is exempt, and it has its own signature |
| Other sites reading answers | CORS allows the shop's address and `CORS_ORIGINS`, which is normally empty |
| Injected scripts | React escapes all text. A Content Security Policy with a new nonce per page runs only our scripts and what they load, such as Razorpay's |
| Clickjacking | `frame-ancestors 'none'` and `X-Frame-Options: DENY` |
| Downgrade to http | Redirect to https, and `Strict-Transport-Security` for a year |
| Open redirects | Addresses to return to after sign-in must be paths of this shop |
| Floods | Limits per IP address in Redis, shared by all instances, with stricter ones for sign-in, email, orders, payments and uploads. If Redis fails, the strict ones close instead of opening |

Helmet sets the remaining headers of the API. `auth.int` and the smoke test check them.

`img-src` allows any https address, because staff may link pictures from other places. If yours all come from the bucket, replace `https:` in `apps/web/src/proxy.ts` with its address.

## Money and stock

| Threat | Protection | Test |
|---|---|---|
| Changed prices | Checkout reads every price again inside the transaction | `orders.int`, `cart.spec.ts` |
| Fake success from the browser | An order is paid only after the signature is right **and** Razorpay confirms the payment, amount, currency and order | `payments.int` "refuses a made-up success" |
| Fake webhooks | HMAC over the raw body, compared in constant time | `payments.int` "ignores a bad signature" |
| Repeated webhooks | Stored once by event id, processed once with the order locked | `payments.int` "handles the same event once" |
| Double orders, double refunds | Idempotency keys with unique constraints | `orders.int`, `payments.int` |
| Selling the same piece twice | Conditional updates and a database constraint | `orders.int` "never sells the last unit twice" |
| Staff marking orders as paid | Not possible for online orders. Cash must be recorded on delivery | `payments.int`, `orders.int` |
| A sandbox payment passing as real | The API does not start in production with the sandbox address | `env.test` |

## Input, output and uploads

- Every body and query is validated with a schema. Unknown fields are dropped, so sending `"role": "ADMIN"` or `"price": 1` has no effect.
- Database access goes through Prisma or tagged templates with parameters. No SQL is built from text that people typed.
- Uploaded pictures are decoded and written again as WebP. That removes location data and anything hidden in the file. Names from the browser are ignored, sizes are limited, and files that do not decode are refused. 3D models must be real glTF 2.0 files.
- Review photos must come from the shop's own upload address.
- Reviews with links, phone numbers or advertising phrases are flagged, and nothing appears before a person has approved it.
- Answers are built from explicit lists of fields. Password hashes, tokens and internal notes are not among them.

## Secrets and stored data

- `.env` is ignored by Git, `.env.example` holds placeholders only, and images contain no secrets. The Razorpay secret stays on the server; the browser gets only the public key id.
- Tokens are stored as hashes. Two-step secrets and queued emails are encrypted with AES-256-GCM.
- The shop never sees card numbers. They are entered in Razorpay's window.
- [database.md](database.md#secrets-and-personal-data) lists how each kind of data is stored and when it is deleted.
- Logs contain no bodies, cookies, query strings or tokens. The API's answers are marked `no-store`.

## Records

`AuditLog` records every change made in the dashboard, with the person, time, address and what changed. `PaymentEvent` records every step of every payment. Triggers in PostgreSQL prevent changing the first and editing the second, also for the application's own database user. Staff with `audit:read` find the log under Activity.

## Dependencies and images

- CI runs `pnpm audit` and fails on serious findings. Dependabot proposes updates every week.
- The lockfile is enforced (`--frozen-lockfile`).
- The images run as an ordinary user. In the production setup the API's file system is read-only, all Linux capabilities are dropped, and only Caddy is reachable from outside.

## What is left to you

- [ ] Make new secrets for production, and keep a copy in a password manager. Losing `DATA_ENCRYPTION_KEY` locks out everyone with two-step sign-in.
- [ ] Turn on two-step sign-in for every staff account, and give each person the smallest role that works.
- [ ] Allow connections to PostgreSQL and Redis only from the API.
- [ ] Give the storage key access to one bucket, with permission to write and nothing else.
- [ ] Check that the shop sees each visitor's own address, as described in [deployment.md](deployment.md#checking-the-client-address). Limits per address depend on it.
- [ ] Store backups in another place and test restoring them.
- [ ] Have the shop tested by an independent person before handling many orders. The tests here were written by its authors.

## When something goes wrong

| Event | First steps |
|---|---|
| A staff account was taken over | Suspend it, which ends its sessions and blocks a new sign-in. Signing it out under Staff or removing its roles also works at once. Then read its entries under Activity |
| `JWT_ACCESS_SECRET` leaked | Replace it and restart. People continue without signing in again, because their refresh tokens stay valid |
| `CSRF_SECRET` leaked | Replace it and restart. Open links for cash on delivery and newsletters stop working |
| `DATA_ENCRYPTION_KEY` leaked | Replace it, clear `mfaSecretEnc` and `mfaEnabledAt` for all users, and ask them to set up two-step sign-in again |
| `STOREFRONT_SECRET` leaked | Replace it on both hosts. It only helps to get around the limits per address |
| Razorpay keys leaked | Rotate the secret in the Razorpay dashboard, update the settings and restart |
| The database leaked | End all sessions with `UPDATE "Session" SET "revokedAt" = now()`, clear Redis, replace all secrets and tell the people affected as the law requires |

Report a weakness to the address in `SUPPORT_EMAIL`, not in a public issue.
